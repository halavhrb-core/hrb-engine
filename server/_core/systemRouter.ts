import { z } from "zod";
import { notifyOwner } from "./notification";
import {
  CONSENT_POLICY_VERSION,
  CONSENT_PURPOSES,
  evaluateLegalDataAdmission,
  getConsentStatus,
  LEGAL_DATA_GATE_NAME_AR,
  LEGAL_DATA_GATE_NAME_EN,
  recordConsent,
} from "./legalDataAdmission";
import {
  platformOwnerProcedure,
  publicProcedure,
  router,
  tenantProcedure,
} from "./trpc";

const consentPurpose = z.enum(CONSENT_PURPOSES);

function trialDays(): number {
  // A trial is an entitlement of the existing tenant, not a second tenant or
  // database. Duration is fixed by the onboarding contract; it never bypasses
  // the Legal Data Admission Gate.
  return 30;
}

export const systemRouter = router({
  health: publicProcedure
    .input(
      z.object({
        timestamp: z.number().min(0, "timestamp cannot be negative"),
      }),
    )
    .query(() => ({ ok: true })),

  subscriptionPolicy: publicProcedure.query(() => ({
    trialDays: trialDays(),
    trialPlan: "FULL_PLATFORM_TRIAL",
    afterTrial: "SUBSCRIPTION_REQUIRED",
    automaticCharge: false,
    realDataRequiresOfficialOrganizationOnboarding: true,
    realDataAllowedOnlyAfterAdmissionGate: true,
    separateTrialDatabase: false,
    tenantMode: "LIVE" as const,
    entryLevels: ["QUICK_LOGIN", "EXPLORATION", "REAL_BUSINESS_ACTIVATION"] as const,
    bankingAndZatcaExcludedFromPilot: true,
  })),

  legalPolicy: publicProcedure.query(() => ({
    gateNameAr: LEGAL_DATA_GATE_NAME_AR,
    gateNameEn: LEGAL_DATA_GATE_NAME_EN,
    defaultState: "LOCKED" as const,
    consentPolicyVersion: CONSENT_POLICY_VERSION,
    principles: [
      "OFFICIAL_ORGANIZATION_REGISTRATION",
      "SERVER_VERIFIED_TENANT_MEMBERSHIP",
      "ACTIVE_TRIAL_OR_SUBSCRIPTION",
      "TENANT_ISOLATION_VERIFIED",
      "PRIVACY_NOTICE_AND_DPA_APPROVED",
      "RETENTION_AND_INCIDENT_RESPONSE_APPROVED",
      "DATA_RESIDENCY_AND_EXTERNAL_PROCESSING_REVIEWED",
    ],
  })),

  admissionStatus: tenantProcedure.query(async ({ ctx }) => {
    return evaluateLegalDataAdmission(ctx.tenantId);
  }),

  consentPolicy: tenantProcedure.query(() => ({
    version: CONSENT_POLICY_VERSION,
    purposes: CONSENT_PURPOSES,
    ownerActivationIsNotUserConsent: true,
    revocable: true,
  })),

  consentStatus: tenantProcedure.query(async ({ ctx }) => ({
    version: CONSENT_POLICY_VERSION,
    purposes: await getConsentStatus(ctx.tenantId, ctx.user.id),
  })),

  grantConsent: tenantProcedure
    .input(
      z.object({
        purpose: consentPurpose,
        policyVersion: z.literal(CONSENT_POLICY_VERSION),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await recordConsent({
        tenantId: ctx.tenantId,
        userId: ctx.user.id,
        purpose: input.purpose,
        status: "GRANTED",
      });
      return {
        success: true,
        purpose: input.purpose,
        policyVersion: CONSENT_POLICY_VERSION,
      };
    }),

  revokeConsent: tenantProcedure
    .input(z.object({ purpose: consentPurpose }))
    .mutation(async ({ ctx, input }) => {
      await recordConsent({
        tenantId: ctx.tenantId,
        userId: ctx.user.id,
        purpose: input.purpose,
        status: "REVOKED",
      });
      return { success: true, purpose: input.purpose };
    }),

  notifyOwner: platformOwnerProcedure
    .input(
      z.object({
        title: z.string().min(1, "title is required"),
        content: z.string().min(1, "content is required"),
      }),
    )
    .mutation(
      async ({ input }) => ({ success: await notifyOwner(input) }) as const,
    ),
});
