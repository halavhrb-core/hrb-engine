import { randomUUID } from "node:crypto";
import type { Express, Request, Response } from "express";
import { sql } from "drizzle-orm";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { MODULE_CODES } from "@shared/enterprise-modules";
import { requestOtp, verifyOtp } from "../auth/otp";
import { recordAuditEvent } from "../auth/auditRecorder";
import { getDb } from "../db";
import { attachTenantMembership } from "./tenantMembership";
import { getSessionCookieOptions } from "./cookies";
import { sdk } from "./sdk";

const TRIAL_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

type SubscriptionRow = {
  plan_code?: string | null;
  status?: string | null;
  trial_start?: Date | string | null;
  trial_end?: Date | string | null;
  auto_renew?: boolean | null;
};

function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) ? normalized : null;
}

function normalizeLabel(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().replace(/\s+/g, " ");
  return normalized.length >= 2 && normalized.length <= max ? normalized : null;
}

function effectiveSubscription(row: SubscriptionRow | undefined) {
  if (!row) {
    return {
      status: "SUBSCRIPTION_REQUIRED" as const,
      entitled: false,
      trialEndsAt: null as string | null,
      daysRemaining: 0,
      paymentRequiredNow: false,
    };
  }
  const storedStatus = String(row.status ?? "PENDING");
  const trialEnd = row.trial_end ? new Date(row.trial_end) : null;
  const validTrialEnd = trialEnd && !Number.isNaN(trialEnd.getTime()) ? trialEnd : null;
  const trialActive = storedStatus === "TRIAL" && Boolean(validTrialEnd && validTrialEnd.getTime() > Date.now());
  const active = storedStatus === "ACTIVE" || trialActive;
  const paymentRequiredNow = storedStatus === "PAST_DUE" ||
    (storedStatus === "TRIAL" && Boolean(validTrialEnd && validTrialEnd.getTime() <= Date.now()));
  return {
    status: paymentRequiredNow ? "PAYMENT_REQUIRED" : storedStatus,
    entitled: active,
    trialEndsAt: validTrialEnd?.toISOString() ?? null,
    daysRemaining: validTrialEnd ? Math.max(0, Math.ceil((validTrialEnd.getTime() - Date.now()) / DAY_MS)) : 0,
    paymentRequiredNow,
  };
}

async function setSession(req: Request, res: Response, openId: string, name: string) {
  const token = await sdk.createSessionToken(openId, { name, expiresInMs: ONE_YEAR_MS });
  res.cookie(COOKIE_NAME, token, {
    ...getSessionCookieOptions(req),
    maxAge: ONE_YEAR_MS,
  });
}

async function authenticatedTenant(req: Request) {
  const user = await sdk.authenticateRequest(req);
  const scoped = await attachTenantMembership(user);
  const tenantId = scoped.tenantId?.trim() ?? "";
  if (!tenantId || tenantId === "default" || tenantId === "1") {
    throw new Error("TENANT_MEMBERSHIP_REQUIRED");
  }
  return { user: scoped, tenantId };
}

export function registerSubscriptionSignupRoutes(app: Express) {
  /** Public commercial terms. There is deliberately no payment credential endpoint in the trial flow. */
  app.get("/api/subscription/policy", (_req, res) => {
    res.json({
      planCode: "FULL_PLATFORM_TRIAL",
      trialDays: TRIAL_DAYS,
      mandatoryForNewAccounts: true,
      priceDuringTrial: 0,
      paymentMethodRequiredDuringTrial: false,
      bankAccountRequiredDuringTrial: false,
      autoRenew: false,
      cancelAnytime: true,
      chargeWithoutExplicitUpgrade: false,
    });
  });

  /** Starts one verified-email subscription path; it creates no user, tenant or subscription before OTP verification. */
  app.post("/api/auth/subscription/start", async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    if (!email) {
      res.status(400).json({ error: "VALID_EMAIL_REQUIRED" });
      return;
    }
    try {
      const result = await requestOtp(email, "email_verify", req.ip);
      if (!result.success) {
        const rateLimited = /الحد|الانتظار|لاحق/i.test(result.message);
        res.status(rateLimited ? 429 : 503).json({ error: rateLimited ? "OTP_RATE_LIMITED" : "OTP_DELIVERY_FAILED", message: result.message });
        return;
      }
      res.status(202).json({ success: true, next: "VERIFY_EMAIL", trialDays: TRIAL_DAYS });
    } catch {
      res.status(503).json({ error: "SUBSCRIPTION_START_UNAVAILABLE" });
    }
  });

  /**
   * Email verification is the creation boundary. New customers receive one tenant,
   * one owner membership and one 30-day full-platform trial in the canonical DB.
   * No card, bank account or external billing identifier is read or persisted.
   */
  app.post("/api/auth/subscription/verify", async (req, res) => {
    const email = normalizeEmail(req.body?.email);
    const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
    const ownerName = normalizeLabel(req.body?.ownerName, 120);
    const businessName = normalizeLabel(req.body?.businessName, 256);
    if (!email || !/^\d{6}$/.test(code) || !ownerName || !businessName) {
      res.status(400).json({ error: "INVALID_SUBSCRIPTION_VERIFICATION" });
      return;
    }

    const verification = await verifyOtp(email, code, "email_verify", req.ip);
    if (!verification.valid) {
      res.status(401).json({ error: "INVALID_OR_EXPIRED_CODE", message: verification.message });
      return;
    }

    const database = await getDb();
    if (!database) {
      res.status(503).json({ error: "DATABASE_UNAVAILABLE" });
      return;
    }

    try {
      const existingUsers = await database.execute(sql`
        SELECT id, openid, name, role, status
        FROM users
        WHERE email IS NOT NULL AND lower(email) = lower(${email})
        ORDER BY id ASC
        LIMIT 2
      `);
      if (existingUsers.rows.length > 1) {
        res.status(409).json({ error: "ACCOUNT_IDENTITY_NOT_UNIQUE" });
        return;
      }

      if (existingUsers.rows.length === 1) {
        const existing = existingUsers.rows[0] as { id: number; openid: string; name?: string | null; role: string; status: string };
        if (existing.status !== "active") {
          res.status(403).json({ error: "ACCOUNT_NOT_ACTIVE" });
          return;
        }
        const memberships = await database.execute(sql`
          SELECT tenant_id
          FROM tenant_memberships
          WHERE user_open_id = ${existing.openid} AND status = 'active'
          ORDER BY created_at DESC
          LIMIT 2
        `);
        if (memberships.rows.length !== 1) {
          res.status(409).json({ error: "ACCOUNT_TENANT_MEMBERSHIP_REQUIRED" });
          return;
        }
        const tenantId = String((memberships.rows[0] as { tenant_id?: unknown }).tenant_id ?? "");
        const subscription = await database.execute(sql`
          SELECT plan_code, status, trial_start, trial_end, auto_renew
          FROM tenant_subscriptions WHERE tenant_id = ${tenantId} LIMIT 1
        `);
        const current = effectiveSubscription(subscription.rows[0] as SubscriptionRow | undefined);
        if (subscription.rows[0] && !current.entitled) {
          res.status(409).json({
            error: "SUBSCRIPTION_REACTIVATION_REQUIRED",
            status: current.status,
            message: "هذا الحساب موجود وله اشتراك سابق غير نشط. سجّل الدخول لإدارة الاشتراك؛ لا تبدأ تجربة جديدة فوق اشتراك منتهٍ أو ملغى.",
          });
          return;
        }
        if (!subscription.rows[0]) {
          await database.execute(sql`
            INSERT INTO tenant_subscriptions
              (tenant_id, plan_code, status, trial_start, trial_end, activated_at, auto_renew)
            VALUES
              (${tenantId}, 'FULL_PLATFORM_TRIAL', 'TRIAL', now(), now() + interval '30 days', now(), false)
          `);
        }
        await setSession(req, res, existing.openid, existing.name || ownerName);
        res.json({ success: true, existingAccount: true, redirectTo: "/subscriber", trialDays: TRIAL_DAYS });
        return;
      }

      const tenantId = `t_${randomUUID().replace(/-/g, "")}`;
      const openId = `sub_${randomUUID().replace(/-/g, "")}`;
      const moduleSettings = JSON.stringify({
        enterprise: {
          enabledModules: [...MODULE_CODES],
          package: "FULL_PLATFORM_TRIAL",
          provisionedBy: "VERIFIED_FREE_SUBSCRIPTION",
        },
      });

      let userId = 0;
      await database.transaction(async (tx) => {
        await tx.execute(sql`
          INSERT INTO tenants (id, name, plan, is_active, settings)
          VALUES (${tenantId}, ${businessName}, 'trial', true, ${moduleSettings}::jsonb)
        `);
        const insertedUser = await tx.execute(sql`
          INSERT INTO users (openid, name, email, loginmethod, role, tenant_id, status, createdat, updatedat, lastsignedin)
          VALUES (${openId}, ${ownerName}, ${email}, 'email_otp', 'admin', ${tenantId}, 'active', now(), now(), now())
          RETURNING id
        `);
        userId = Number((insertedUser.rows[0] as { id?: unknown } | undefined)?.id ?? 0);
        if (!userId) throw new Error("USER_CREATE_FAILED");

        await tx.execute(sql`
          INSERT INTO tenant_memberships (user_open_id, tenant_id, tenant_role, status)
          VALUES (${openId}, ${tenantId}, 'owner', 'active')
        `);
        await tx.execute(sql`
          INSERT INTO tenant_subscriptions
            (tenant_id, plan_code, status, trial_start, trial_end, activated_at, auto_renew)
          VALUES
            (${tenantId}, 'FULL_PLATFORM_TRIAL', 'TRIAL', now(), now() + interval '30 days', now(), false)
        `);
        await tx.execute(sql`
          INSERT INTO legal_data_admissions (tenant_id, status)
          VALUES (${tenantId}, 'LOCKED')
          ON CONFLICT (tenant_id) DO NOTHING
        `);
        await tx.execute(sql`
          INSERT INTO business_activation_journeys
            (tenant_id, entry_level, activation_status, trial_started_at, trial_ends_at, created_by, updated_by)
          VALUES
            (${tenantId}, 'REAL_BUSINESS_ACTIVATION', 'TRIAL_ACTIVE', now(), now() + interval '30 days', ${userId}, ${userId})
        `);
        await tx.execute(sql`
          INSERT INTO business_onboarding_audit_log
            (tenant_id, action, actor_id, correlation_id, subject_type, subject_ref, detail)
          VALUES
            (${tenantId}, 'VERIFIED_FREE_SUBSCRIPTION_CREATED', ${userId}, ${randomUUID()}, 'TENANT', ${tenantId},
             ${JSON.stringify({ planCode: "FULL_PLATFORM_TRIAL", trialDays: TRIAL_DAYS, autoRenew: false, paymentMethodCollected: false })}::jsonb)
        `);
      });

      await setSession(req, res, openId, ownerName);
      try {
        await recordAuditEvent({
          userId,
          tenantId,
          action: "verified_free_subscription_created",
          entityType: "tenant_subscription",
          entityId: tenantId,
          metadata: { planCode: "FULL_PLATFORM_TRIAL", trialDays: TRIAL_DAYS, autoRenew: false },
          auditStatus: "success",
        });
      } catch {
        console.error("[Subscription] Secondary audit write failed; primary onboarding audit preserved");
      }
      res.status(201).json({
        success: true,
        existingAccount: false,
        redirectTo: "/subscriber",
        tenantId,
        planCode: "FULL_PLATFORM_TRIAL",
        trialDays: TRIAL_DAYS,
        autoRenew: false,
        paymentMethodCollected: false,
      });
    } catch {
      console.error("[Subscription] Verified enrollment failed; details redacted");
      res.status(500).json({ error: "SUBSCRIPTION_ENROLLMENT_FAILED" });
    }
  });

  app.get("/api/subscription/status", async (req, res) => {
    try {
      const { tenantId } = await authenticatedTenant(req);
      const database = await getDb();
      if (!database) {
        res.status(503).json({ error: "DATABASE_UNAVAILABLE" });
        return;
      }
      const result = await database.execute(sql`
        SELECT plan_code, status, trial_start, trial_end, auto_renew
        FROM tenant_subscriptions WHERE tenant_id = ${tenantId} LIMIT 1
      `);
      const row = result.rows[0] as SubscriptionRow | undefined;
      const effective = effectiveSubscription(row);
      res.json({
        tenantId,
        planCode: row?.plan_code ?? null,
        storedStatus: row?.status ?? null,
        ...effective,
        trialStartsAt: row?.trial_start ? new Date(row.trial_start).toISOString() : null,
        autoRenew: false,
        cancelAnytime: true,
        paymentMethodAttached: false,
        bankAccountAttached: false,
        paymentMethodRequiredDuringTrial: false,
      });
    } catch {
      res.status(401).json({ error: "AUTHENTICATED_TENANT_REQUIRED" });
    }
  });

  app.post("/api/subscription/cancel", async (req, res) => {
    try {
      const { user, tenantId } = await authenticatedTenant(req);
      if (user.role !== "admin") {
        res.status(403).json({ error: "TENANT_ADMIN_REQUIRED" });
        return;
      }
      const database = await getDb();
      if (!database) {
        res.status(503).json({ error: "DATABASE_UNAVAILABLE" });
        return;
      }
      const current = await database.execute(sql`
        SELECT status FROM tenant_subscriptions WHERE tenant_id = ${tenantId} LIMIT 1
      `);
      if (!current.rows[0]) {
        res.status(404).json({ error: "SUBSCRIPTION_NOT_FOUND" });
        return;
      }
      if (String((current.rows[0] as { status?: unknown }).status) === "CANCELLED") {
        res.json({ success: true, idempotent: true, status: "CANCELLED", autoRenew: false });
        return;
      }
      await database.transaction(async (tx) => {
        await tx.execute(sql`
          UPDATE tenant_subscriptions
          SET status = 'CANCELLED', auto_renew = false, updated_at = now()
          WHERE tenant_id = ${tenantId}
        `);
        await tx.execute(sql`
          UPDATE business_activation_journeys
          SET activation_status = 'SUSPENDED', updated_by = ${user.id}, updated_at = now()
          WHERE tenant_id = ${tenantId}
        `);
        await tx.execute(sql`
          INSERT INTO business_onboarding_audit_log
            (tenant_id, action, actor_id, correlation_id, subject_type, subject_ref, detail)
          VALUES
            (${tenantId}, 'SUBSCRIPTION_CANCELLED', ${user.id}, ${randomUUID()}, 'TENANT_SUBSCRIPTION', ${tenantId},
             ${JSON.stringify({ autoRenew: false, paymentMethodAttached: false })}::jsonb)
        `);
      });
      res.json({ success: true, idempotent: false, status: "CANCELLED", autoRenew: false });
    } catch {
      res.status(401).json({ error: "AUTHENTICATED_TENANT_REQUIRED" });
    }
  });
}
