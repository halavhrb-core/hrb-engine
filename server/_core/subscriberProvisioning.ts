import { TRIAL_TERMS_AR } from "@shared/trialTerms";
import { INDIVIDUAL_TERMS_AR } from "@shared/individualAccount";
import { personalWorkspace, isTrialAcceptance, TRIAL_REQUIRED, type TrialAcceptance } from "./trialAcceptance";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { MODULE_CODES } from "@shared/enterprise-modules";
import { recordAuditEvent } from "../auth/auditRecorder";
import { getDb } from "../db";

export const SUBSCRIBER_TRIAL_DAYS = 30;

export type SubscriberIdentityProvider = "email_otp" | "google" | "microsoft" | "apple";

export type ProvisionVerifiedSubscriberInput = {
  email: string;
  ownerName: string;
  businessName: string;
  provider: SubscriberIdentityProvider;
  trialAcceptance: TrialAcceptance;
  providerId?: string | null;
};

export type ProvisionedSubscriber = {
  userId: number;
  openId: string;
  tenantId: string;
  name: string;
  role: "admin";
  redirectTo: "/subscriber" | "/activation";
  planCode: "FULL_PLATFORM_TRIAL";
  trialDays: number;
  autoRenew: false;
  paymentMethodCollected: false;
};

export class SubscriberProvisioningError extends Error {
  constructor(
    public readonly code: string,
    public readonly httpStatus: number,
    public readonly publicMessage: string,
  ) {
    super(code);
    this.name = "SubscriberProvisioningError";
  }
}

export function normalizeVerifiedEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) ? normalized : null;
}

export function normalizeSubscriberLabel(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().replace(/\s+/g, " ");
  return normalized.length >= 2 && normalized.length <= max ? normalized : null;
}

/**
 * Single creation boundary for every verified new HRB customer.
 *
 * Email OTP, Google and Microsoft all arrive here only after the identity proof
 * has succeeded. The function then creates exactly one tenant, one tenant owner,
 * one full-platform trial and the corresponding audit trail in one transaction.
 *
 * Existing email identities are deliberately rejected instead of being silently
 * signed in. That keeps "new account" and "sign in" as separate operations.
 */
export async function provisionVerifiedSubscriber(
  input: ProvisionVerifiedSubscriberInput,
): Promise<ProvisionedSubscriber> {
  const receipt = input.trialAcceptance;
  if (!isTrialAcceptance(receipt)) {
    throw new SubscriberProvisioningError(TRIAL_REQUIRED.error, 400, TRIAL_REQUIRED.message);
  }
  const email = normalizeVerifiedEmail(input.email);
  const ownerName = normalizeSubscriberLabel(input.ownerName, 120);
  const profile = receipt.accountType === "individual"
    ? { accountType: receipt.accountType, profession: receipt.profession } : undefined;
  const businessName = profile ? personalWorkspace(profile.profession) : normalizeSubscriberLabel(input.businessName, 256);
  const providerId = typeof input.providerId === "string" && input.providerId.trim()
    ? input.providerId.trim()
    : null;

  if (!email || !ownerName || !businessName) {
    throw new SubscriberProvisioningError(
      "INVALID_VERIFIED_SUBSCRIBER",
      400,
      "بيانات إنشاء الحساب غير مكتملة.",
    );
  }
  if (input.provider !== "email_otp" && !providerId) {
    throw new SubscriberProvisioningError(
      "VERIFIED_PROVIDER_ID_REQUIRED",
      400,
      "تعذّر إثبات هوية مزود الدخول.",
    );
  }

  const database = await getDb();
  if (!database) {
    throw new SubscriberProvisioningError(
      "DATABASE_UNAVAILABLE",
      503,
      "قاعدة البيانات غير متاحة حالياً.",
    );
  }

  const tenantId = `t_${randomUUID().replace(/-/g, "")}`;
  const openId = `sub_${randomUUID().replace(/-/g, "")}`;
  const moduleSettings = JSON.stringify({
    profile,
    enterprise: {
      enabledModules: [...MODULE_CODES],
      package: "FULL_PLATFORM_TRIAL",
      provisionedBy: "VERIFIED_IDENTITY_SUBSCRIPTION",
    },
  });
  let userId = 0;

  await database.transaction(async (tx) => {
    // Serialize creation for the same normalized email so two simultaneous
    // provider callbacks cannot create two tenants for one person.
    await tx.execute(sql`
      SELECT pg_advisory_xact_lock(
        hashtext('hrb_verified_subscriber'),
        hashtext(${email})
      )
    `);

    const existingEmail = await tx.execute(sql`
      SELECT id
      FROM users
      WHERE email IS NOT NULL AND lower(trim(email)) = lower(${email})
      LIMIT 2
    `);
    if (existingEmail.rows.length > 0) {
      throw new SubscriberProvisioningError(
        "ACCOUNT_ALREADY_EXISTS",
        409,
        "هذا البريد مرتبط بحساب قائم. استخدم تسجيل الدخول بدلاً من إنشاء حساب جديد.",
      );
    }

    if (input.provider !== "email_otp" && providerId) {
      // Changing a contact address must not permit two concurrent signups of one subject.
      await tx.execute(sql`
        SELECT pg_advisory_xact_lock(hashtext('hrb_verified_provider'), hashtext(${input.provider + ":" + providerId}))
      `);
      const existingProvider = await tx.execute(sql`
        SELECT id
        FROM users
        WHERE oauth_provider = ${input.provider}
          AND oauth_provider_id = ${providerId}
        LIMIT 1
      `);
      if (existingProvider.rows.length > 0) {
        throw new SubscriberProvisioningError(
          "ACCOUNT_ALREADY_EXISTS",
          409,
          "حساب مزود الدخول هذا مرتبط بحساب HRB قائم. استخدم تسجيل الدخول.",
        );
      }
    }

    await tx.execute(sql`
      INSERT INTO tenants (id, name, plan, is_active, settings)
      VALUES (${tenantId}, ${businessName}, 'trial', true, ${moduleSettings}::jsonb)
    `);

    const insertedUser = await tx.execute(sql`
      INSERT INTO users
        (openid, name, email, loginmethod, role, tenant_id, status,
         oauth_provider, oauth_provider_id, createdat, updatedat, lastsignedin)
      VALUES
        (${openId}, ${ownerName}, ${email}, ${input.provider}, 'admin', ${tenantId}, 'active',
         ${input.provider === "email_otp" ? null : input.provider}, ${providerId}, now(), now(), now())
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
        (${tenantId}, 'FULL_PLATFORM_TRIAL', 'TRIAL', now(), now() + (${SUBSCRIBER_TRIAL_DAYS} * interval '1 day'), now(), false)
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
        (${tenantId}, 'REAL_BUSINESS_ACTIVATION', 'TRIAL_ACTIVE', now(), now() + (${SUBSCRIBER_TRIAL_DAYS} * interval '1 day'), ${userId}, ${userId})
    `);
    await tx.execute(sql`
      INSERT INTO business_onboarding_audit_log
        (tenant_id, action, actor_id, correlation_id, subject_type, subject_ref, detail)
      VALUES
        (${tenantId}, 'VERIFIED_SUBSCRIPTION_CREATED', ${userId}, ${randomUUID()}, 'TENANT', ${tenantId},
         ${JSON.stringify({
           provider: input.provider,
           profile,
           trialAcceptance: {
             accepted: true,
             version: receipt.version,
             acceptedAt: receipt.acceptedAt,
             text: profile ? INDIVIDUAL_TERMS_AR : TRIAL_TERMS_AR,
           },
           planCode: "FULL_PLATFORM_TRIAL",
           trialDays: SUBSCRIBER_TRIAL_DAYS,
           autoRenew: false,
           paymentMethodCollected: false,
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
        trialDays: SUBSCRIBER_TRIAL_DAYS,
        autoRenew: false,
      },
      auditStatus: "success",
    });
  } catch {
    // The primary onboarding audit is part of the transaction above. This
    // secondary ledger must not turn a successfully provisioned account into a
    // false failure response.
    console.error("[Subscription] Secondary audit write failed; primary audit preserved");
  }

  return {
    userId,
    openId,
    tenantId,
    name: ownerName,
    role: "admin",
    redirectTo: profile ? "/subscriber" : "/activation",
    planCode: "FULL_PLATFORM_TRIAL",
    trialDays: SUBSCRIBER_TRIAL_DAYS,
    autoRenew: false,
    paymentMethodCollected: false,
  };
}
