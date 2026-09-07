import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import { sql } from "drizzle-orm";
import { MODULE_CODES } from "@shared/enterprise-modules";
import { recordAuditEvent } from "../auth/auditRecorder";
import { getDb } from "../db";
import { hashPassword, MIN_PASSWORD_LENGTH } from "./passwordCredential";
import { getSessionCookieOptions } from "./cookies";

export const TRIAL_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const SIGNUP_CONTEXT_COOKIE = "hrb_signup_context";
const SIGNUP_CONTEXT_MAX_AGE_MS = 10 * 60 * 1000;

export type VerifiedSignupProvider = "email" | "google" | "microsoft";

export type VerifiedSignupInput = {
  email: string;
  ownerName: string;
  businessName: string;
  provider: VerifiedSignupProvider;
  providerId?: string | null;
  password?: string | null;
};

type SubscriptionRow = {
  plan_code?: string | null;
  status?: string | null;
  trial_start?: Date | string | null;
  trial_end?: Date | string | null;
  auto_renew?: boolean | null;
};

export type VerifiedSignupResult = {
  existingAccount: boolean;
  userId: number;
  openId: string;
  name: string;
  role: string;
  tenantId: string;
  redirectTo: string;
  trialDays: number;
  planCode: string;
  autoRenew: false;
  paymentMethodCollected: false;
};

export type SocialSignupContext = {
  provider: Exclude<VerifiedSignupProvider, "email">;
  ownerName: string;
  businessName: string;
};

export class VerifiedSignupError extends Error {
  constructor(
    public readonly code: string,
    public readonly httpStatus: number,
    public readonly publicMessage?: string,
  ) {
    super(code);
    this.name = "VerifiedSignupError";
  }
}

export function normalizeSignupEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) ? normalized : null;
}

export function normalizeSignupLabel(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().replace(/\s+/g, " ");
  return normalized.length >= 2 && normalized.length <= max ? normalized : null;
}

export function effectiveSubscription(row: SubscriptionRow | undefined) {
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

export function setSocialSignupContext(
  req: Request,
  res: Response,
  context: SocialSignupContext,
): void {
  res.cookie(SIGNUP_CONTEXT_COOKIE, JSON.stringify(context), {
    ...getSessionCookieOptions(req),
    httpOnly: true,
    sameSite: "lax",
    maxAge: SIGNUP_CONTEXT_MAX_AGE_MS,
  });
}

export function readSocialSignupContext(
  req: Request,
  provider: string,
): SocialSignupContext | null {
  const raw = req.cookies?.[SIGNUP_CONTEXT_COOKIE];
  if (typeof raw !== "string" || !raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SocialSignupContext>;
    const ownerName = normalizeSignupLabel(parsed.ownerName, 120);
    const businessName = normalizeSignupLabel(parsed.businessName, 256);
    if (
      (parsed.provider !== "google" && parsed.provider !== "microsoft") ||
      parsed.provider !== provider ||
      !ownerName ||
      !businessName
    ) {
      return null;
    }
    return { provider: parsed.provider, ownerName, businessName };
  } catch {
    return null;
  }
}

export function clearSocialSignupContext(req: Request, res: Response): void {
  res.clearCookie(SIGNUP_CONTEXT_COOKIE, {
    ...getSessionCookieOptions(req),
    httpOnly: true,
    sameSite: "lax",
  });
}

function loginMethod(provider: VerifiedSignupProvider): string {
  return provider === "email" ? "email_otp" : provider;
}

/**
 * Canonical creation boundary for every new HRB customer after identity proof.
 * It creates exactly one tenant, one owner membership and one trial. A verified
 * second provider with the same email reuses that account instead of creating a
 * parallel tenant.
 */
export async function enrollVerifiedSubscriber(input: VerifiedSignupInput): Promise<VerifiedSignupResult> {
  const email = normalizeSignupEmail(input.email);
  const ownerName = normalizeSignupLabel(input.ownerName, 120);
  const businessName = normalizeSignupLabel(input.businessName, 256);
  if (!email || !ownerName || !businessName) {
    throw new VerifiedSignupError("INVALID_VERIFIED_SIGNUP", 400);
  }
  if (input.provider !== "email" && !input.providerId) {
    throw new VerifiedSignupError("VERIFIED_PROVIDER_ID_REQUIRED", 400);
  }
  if (input.password && input.password.length < MIN_PASSWORD_LENGTH) {
    throw new VerifiedSignupError(
      "PASSWORD_TOO_SHORT",
      400,
      `يجب أن تتكون كلمة المرور من ${MIN_PASSWORD_LENGTH} أحرف على الأقل.`,
    );
  }

  const database = await getDb();
  if (!database) throw new VerifiedSignupError("DATABASE_UNAVAILABLE", 503);

  if (input.provider !== "email" && input.providerId) {
    const linked = await database.execute(sql`
      SELECT id, email
      FROM users
      WHERE oauth_provider = ${input.provider}
        AND oauth_provider_id = ${input.providerId}
      ORDER BY id ASC
      LIMIT 2
    `);
    if (linked.rows.length > 1) {
      throw new VerifiedSignupError("SOCIAL_IDENTITY_NOT_UNIQUE", 409);
    }
    if (linked.rows.length === 1) {
      const linkedEmail = String((linked.rows[0] as { email?: unknown }).email ?? "").trim().toLowerCase();
      if (linkedEmail && linkedEmail !== email) {
        throw new VerifiedSignupError("SOCIAL_IDENTITY_ALREADY_LINKED", 409);
      }
    }
  }

  const existingUsers = await database.execute(sql`
    SELECT id, openid, name, role, status
    FROM users
    WHERE email IS NOT NULL AND lower(email) = lower(${email})
    ORDER BY id ASC
    LIMIT 2
  `);
  if (existingUsers.rows.length > 1) {
    throw new VerifiedSignupError("ACCOUNT_IDENTITY_NOT_UNIQUE", 409);
  }

  if (existingUsers.rows.length === 1) {
    const existing = existingUsers.rows[0] as {
      id: number;
      openid: string;
      name?: string | null;
      role: string;
      status: string;
    };
    if (existing.status !== "active") {
      throw new VerifiedSignupError("ACCOUNT_NOT_ACTIVE", 403);
    }

    const memberships = await database.execute(sql`
      SELECT tenant_id
      FROM tenant_memberships
      WHERE user_open_id = ${existing.openid} AND status = 'active'
      ORDER BY created_at DESC
      LIMIT 2
    `);
    if (memberships.rows.length !== 1) {
      throw new VerifiedSignupError("ACCOUNT_TENANT_MEMBERSHIP_REQUIRED", 409);
    }
    const tenantId = String((memberships.rows[0] as { tenant_id?: unknown }).tenant_id ?? "");
    if (!tenantId || tenantId === "default" || tenantId === "1") {
      throw new VerifiedSignupError("ACCOUNT_TENANT_MEMBERSHIP_REQUIRED", 409);
    }

    const subscription = await database.execute(sql`
      SELECT plan_code, status, trial_start, trial_end, auto_renew
      FROM tenant_subscriptions WHERE tenant_id = ${tenantId} LIMIT 1
    `);
    const current = effectiveSubscription(subscription.rows[0] as SubscriptionRow | undefined);
    if (subscription.rows[0] && !current.entitled) {
      throw new VerifiedSignupError(
        "SUBSCRIPTION_REACTIVATION_REQUIRED",
        409,
        "هذا الحساب موجود وله اشتراك سابق غير نشط. سجّل الدخول لإدارة الاشتراك؛ لا تبدأ تجربة جديدة فوق اشتراك منتهٍ أو ملغى.",
      );
    }

    await database.transaction(async (tx) => {
      if (!subscription.rows[0]) {
        await tx.execute(sql`
          INSERT INTO tenant_subscriptions
            (tenant_id, plan_code, status, trial_start, trial_end, activated_at, auto_renew)
          VALUES
            (${tenantId}, 'FULL_PLATFORM_TRIAL', 'TRIAL', now(), now() + interval '30 days', now(), false)
        `);
      }
      if (input.provider !== "email" && input.providerId) {
        await tx.execute(sql`
          UPDATE users
          SET oauth_provider = ${input.provider},
              oauth_provider_id = ${input.providerId},
              loginmethod = ${loginMethod(input.provider)},
              lastsignedin = now(),
              updatedat = now()
          WHERE id = ${existing.id}
        `);
      }
    });

    return {
      existingAccount: true,
      userId: existing.id,
      openId: existing.openid,
      name: existing.name || ownerName,
      role: existing.role,
      tenantId,
      redirectTo: "/subscriber",
      trialDays: TRIAL_DAYS,
      planCode: "FULL_PLATFORM_TRIAL",
      autoRenew: false,
      paymentMethodCollected: false,
    };
  }

  const tenantId = `t_${randomUUID().replace(/-/g, "")}`;
  const openId = `sub_${randomUUID().replace(/-/g, "")}`;
  const moduleSettings = JSON.stringify({
    enterprise: {
      enabledModules: [...MODULE_CODES],
      package: "FULL_PLATFORM_TRIAL",
      provisionedBy: "VERIFIED_IDENTITY_SUBSCRIPTION",
    },
  });
  const passwordHash = input.password ? await hashPassword(input.password) : null;
  let userId = 0;

  await database.transaction(async (tx) => {
    await tx.execute(sql`
      INSERT INTO tenants (id, name, plan, is_active, settings)
      VALUES (${tenantId}, ${businessName}, 'trial', true, ${moduleSettings}::jsonb)
    `);
    const insertedUser = await tx.execute(sql`
      INSERT INTO users
        (openid, name, email, loginmethod, role, tenant_id, status, oauth_provider, oauth_provider_id, createdat, updatedat, lastsignedin)
      VALUES
        (${openId}, ${ownerName}, ${email}, ${loginMethod(input.provider)}, 'admin', ${tenantId}, 'active',
         ${input.provider === "email" ? null : input.provider}, ${input.providerId ?? null}, now(), now(), now())
      RETURNING id
    `);
    userId = Number((insertedUser.rows[0] as { id?: unknown } | undefined)?.id ?? 0);
    if (!userId) throw new Error("USER_CREATE_FAILED");

    if (passwordHash) {
      await tx.execute(sql`
        INSERT INTO user_password_credentials
          (user_id, password_hash, password_changed_at, must_change_password)
        VALUES (${userId}, ${passwordHash}, now(), false)
      `);
    }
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
        (${tenantId}, 'VERIFIED_SUBSCRIPTION_CREATED', ${userId}, ${randomUUID()}, 'TENANT', ${tenantId},
         ${JSON.stringify({
           provider: input.provider,
           planCode: "FULL_PLATFORM_TRIAL",
           trialDays: TRIAL_DAYS,
           autoRenew: false,
           paymentMethodCollected: false,
           passwordSet: Boolean(passwordHash),
         })}::jsonb)
    `);
  });

  try {
    await recordAuditEvent({
      userId,
      tenantId,
      action: "verified_subscription_created",
      entityType: "tenant_subscription",
      entityId: tenantId,
      metadata: {
        provider: input.provider,
        planCode: "FULL_PLATFORM_TRIAL",
        trialDays: TRIAL_DAYS,
        autoRenew: false,
        passwordSet: Boolean(passwordHash),
      },
      auditStatus: "success",
    });
  } catch {
    console.error("[Subscription] Secondary audit write failed; primary onboarding audit preserved");
  }

  return {
    existingAccount: false,
    userId,
    openId,
    name: ownerName,
    role: "admin",
    tenantId,
    redirectTo: "/subscriber",
    trialDays: TRIAL_DAYS,
    planCode: "FULL_PLATFORM_TRIAL",
    autoRenew: false,
    paymentMethodCollected: false,
  };
}
