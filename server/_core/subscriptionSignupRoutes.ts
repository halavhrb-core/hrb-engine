import { INDIVIDUAL_TERMS_AR, INDIVIDUAL_TERMS_VERSION, PROFESSIONS } from "@shared/individualAccount";
import { TRIAL_TERMS_AR, TRIAL_TERMS_VERSION } from "@shared/trialTerms";
import { signupWorkspaceName, captureTrialAcceptance, TRIAL_REQUIRED } from "./trialAcceptance";
import { randomUUID } from "node:crypto";
import type { Express, Request, Response } from "express";
import { sql } from "drizzle-orm";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { canIssueMail, MAIL_UNAVAILABLE } from "../auth/mailDelivery";
import { requestOtp, verifyOtp } from "../auth/otp";
import { getDb } from "../db";
import { attachTenantMembership } from "./tenantMembership";
import { getSessionCookieOptions } from "./cookies";
import { sdk } from "./sdk";
import {
  normalizeSubscriberLabel,
  normalizeVerifiedEmail,
  provisionVerifiedSubscriber,
  SubscriberProvisioningError,
  SUBSCRIBER_TRIAL_DAYS,
} from "./subscriberProvisioning";

import { effectiveSubscription, type SubscriptionRow } from "./subscriptionState";
import { resolveTenantId } from "./tenant";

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
  return { user: scoped, tenantId: resolveTenantId(scoped) };
}

export function registerSubscriptionSignupRoutes(app: Express) {
  /** Public commercial terms. There is deliberately no payment credential endpoint in the trial flow. */
  app.get("/api/subscription/policy", (_req, res) => {
    res.json({
      planCode: "FULL_PLATFORM_TRIAL",
      termsText: TRIAL_TERMS_AR,
      termsVersion: TRIAL_TERMS_VERSION,
      individual: {
        termsText: INDIVIDUAL_TERMS_AR, termsVersion: INDIVIDUAL_TERMS_VERSION,
        professions: PROFESSIONS, businessRequired: false,
      },
      explicitAcceptanceRequired: true,
      trialDays: SUBSCRIBER_TRIAL_DAYS,
      mandatoryForNewAccounts: true,
      priceDuringTrial: 0,
      paymentMethodRequiredDuringTrial: false,
      bankAccountRequiredDuringTrial: false,
      autoRenew: false,
      cancelAnytime: true,
      chargeWithoutExplicitUpgrade: false,
    });
  });

  /** Starts verified-email registration; it creates no account before OTP verification. */
  app.post("/api/auth/subscription/start", async (req, res) => {
    const email = normalizeVerifiedEmail(req.body?.email);
    if (!email) {
      res.status(400).json({ error: "VALID_EMAIL_REQUIRED" });
      return;
    }
    if (!captureTrialAcceptance(req)) return void res.status(400).json(TRIAL_REQUIRED);
    res.set("Cache-Control", "no-store");
    if (!canIssueMail(email)) return void res.status(503).json(MAIL_UNAVAILABLE);
    try {
      const result = await requestOtp(email, "email_verify", req.ip);
      if (!result.success) {
        const rateLimited = /الحد|الانتظار|لاحق/i.test(result.message);
        res.status(rateLimited ? 429 : 503).json({
          error: rateLimited ? "OTP_RATE_LIMITED" : "OTP_DELIVERY_FAILED",
          message: result.message,
        });
        return;
      }
      res.status(202).json({
        success: true,
        next: "VERIFY_EMAIL",
        trialDays: SUBSCRIBER_TRIAL_DAYS,
      });
    } catch {
      res.status(503).json({ error: "SUBSCRIPTION_START_UNAVAILABLE" });
    }
  });

  /**
   * Email verification is the account-creation boundary. Existing identities are
   * rejected here and must use the login tab instead of being silently signed in.
   */
  app.post("/api/auth/subscription/verify", async (req, res) => {
    const email = normalizeVerifiedEmail(req.body?.email);
    const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
    const ownerName = normalizeSubscriberLabel(req.body?.ownerName, 120);
    const businessName = normalizeSubscriberLabel(signupWorkspaceName(req.body), 256);
    if (!email || !/^\d{6}$/.test(code) || !ownerName || !businessName) {
      res.status(400).json({ error: "INVALID_SUBSCRIPTION_VERIFICATION" });
      return;
    }

    const trialAcceptance = captureTrialAcceptance(req);
    if (!trialAcceptance) return void res.status(400).json(TRIAL_REQUIRED);
    let verification;
    try {
      verification = await verifyOtp(email, code, "email_verify", req.ip);
    } catch {
      return void res.status(503).json({ error: "SUBSCRIPTION_VERIFICATION_UNAVAILABLE" });
    }
    if (!verification.valid) {
      res.status(401).json({
        error: "INVALID_OR_EXPIRED_CODE",
        message: verification.message,
      });
      return;
    }

    try {
      const subscriber = await provisionVerifiedSubscriber({
        email,
        ownerName,
        businessName,
        provider: "email_otp",
        trialAcceptance,
      });
      await setSession(req, res, subscriber.openId, subscriber.name);
      // Keep the public creation response intentionally small. The session cookie
      // carries identity; browser code does not need internal user/openId values.
      res.status(201).json({
        success: true,
        existingAccount: false,
        redirectTo: subscriber.redirectTo,
        tenantId: subscriber.tenantId,
        planCode: subscriber.planCode,
        trialDays: subscriber.trialDays,
        autoRenew: subscriber.autoRenew,
        paymentMethodCollected: subscriber.paymentMethodCollected,
      });
    } catch (error) {
      if (error instanceof SubscriberProvisioningError) {
        res.status(error.httpStatus).json({
          error: error.code,
          message: error.publicMessage,
        });
        return;
      }
      console.error("[Subscription] Verified enrollment failed; details redacted");
      res.status(500).json({ error: "SUBSCRIPTION_ENROLLMENT_FAILED" });
    }
  });

  app.get("/api/subscription/status", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const scope = await authenticatedTenant(req).catch(() => null);
    if (!scope) return void res.status(401).json({ error: "AUTHENTICATED_TENANT_REQUIRED" });
    const { tenantId } = scope;
    try {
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
        autoRenew: row?.auto_renew === true,
        cancelAnytime: true,
        paymentMethodAttached: false,
        bankAccountAttached: false,
        paymentMethodRequiredDuringTrial: false,
      });
    } catch {
      res.status(503).json({ error: "SUBSCRIPTION_UNAVAILABLE" });
    }
  });

  app.post("/api/subscription/cancel", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const scope = await authenticatedTenant(req).catch(() => null);
    if (!scope) return void res.status(401).json({ error: "AUTHENTICATED_TENANT_REQUIRED" });
    const { user, tenantId } = scope;
    try {
      if (user.role !== "admin") {
        res.status(403).json({ error: "TENANT_ADMIN_REQUIRED" });
        return;
      }
      const database = await getDb();
      if (!database) {
        res.status(503).json({ error: "DATABASE_UNAVAILABLE" });
        return;
      }
      const result = await database.transaction(async (tx) => {
        const current = await tx.execute(sql`
          SELECT status FROM tenant_subscriptions WHERE tenant_id = ${tenantId} FOR UPDATE
        `);
        if (!current.rows[0]) return "missing";
        if (current.rows[0].status === "CANCELLED") return "unchanged";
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
        return "cancelled";
      });
      if (result === "missing") return void res.status(404).json({ error: "SUBSCRIPTION_NOT_FOUND" });
      res.json({
        success: true,
        idempotent: result === "unchanged",
        status: "CANCELLED",
        autoRenew: false,
      });
    } catch {
      res.status(503).json({ error: "SUBSCRIPTION_UNAVAILABLE" });
    }
  });
}
