import { z } from "zod";
import { sql } from "drizzle-orm";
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
import { platformOwnerProcedure, publicProcedure, router, tenantProcedure } from "./trpc";
import { getDb } from "../db";
import { listPrivateSourceBoundAgents } from "./sourceBoundAgents";
import { getObservabilitySnapshot } from "./observability";

const consentPurpose = z.enum(CONSENT_PURPOSES);
const themePreference = z.enum(["system", "light", "dark"]);
const languagePreference = z.enum(["ar", "en"]);
const iconPreference = z.enum(["primary", "dark", "wireframe"]);

function trialDays(): number { return 30; }
async function requireDb() { const db = await getDb(); if (!db) throw new Error("Database unavailable"); return db; }
function configured(value: string | undefined): boolean { return Boolean(value?.trim()); }

export const systemRouter = router({
  health: publicProcedure.input(z.object({ timestamp: z.number().min(0, "timestamp cannot be negative") })).query(() => ({ ok: true })),

  subscriptionPolicy: publicProcedure.query(() => ({
    trialDays: trialDays(), trialPlan: "FULL_PLATFORM_TRIAL", afterTrial: "SUBSCRIPTION_REQUIRED",
    automaticCharge: false, realDataRequiresOfficialOrganizationOnboarding: true,
    realDataAllowedOnlyAfterAdmissionGate: true, separateTrialDatabase: false, tenantMode: "LIVE" as const,
    entryLevels: ["QUICK_LOGIN", "EXPLORATION", "REAL_BUSINESS_ACTIVATION"] as const,
    bankingAndZatcaExcludedFromPilot: true,
  })),

  legalPolicy: publicProcedure.query(() => ({
    gateNameAr: LEGAL_DATA_GATE_NAME_AR, gateNameEn: LEGAL_DATA_GATE_NAME_EN, defaultState: "LOCKED" as const,
    consentPolicyVersion: CONSENT_POLICY_VERSION,
    principles: ["OFFICIAL_ORGANIZATION_REGISTRATION", "SERVER_VERIFIED_TENANT_MEMBERSHIP", "ACTIVE_TRIAL_OR_SUBSCRIPTION", "TENANT_ISOLATION_VERIFIED", "PRIVACY_NOTICE_AND_DPA_APPROVED", "RETENTION_AND_INCIDENT_RESPONSE_APPROVED", "DATA_RESIDENCY_AND_EXTERNAL_PROCESSING_REVIEWED"],
  })),

  admissionStatus: tenantProcedure.query(async ({ ctx }) => evaluateLegalDataAdmission(ctx.tenantId)),
  consentPolicy: tenantProcedure.query(() => ({ version: CONSENT_POLICY_VERSION, purposes: CONSENT_PURPOSES, ownerActivationIsNotUserConsent: true, revocable: true })),
  consentStatus: tenantProcedure.query(async ({ ctx }) => ({ version: CONSENT_POLICY_VERSION, purposes: await getConsentStatus(ctx.tenantId, ctx.user.id) })),
  grantConsent: tenantProcedure.input(z.object({ purpose: consentPurpose, policyVersion: z.literal(CONSENT_POLICY_VERSION) })).mutation(async ({ ctx, input }) => {
    await recordConsent({ tenantId: ctx.tenantId, userId: ctx.user.id, purpose: input.purpose, status: "GRANTED" });
    return { success: true, purpose: input.purpose, policyVersion: CONSENT_POLICY_VERSION };
  }),
  revokeConsent: tenantProcedure.input(z.object({ purpose: consentPurpose })).mutation(async ({ ctx, input }) => {
    await recordConsent({ tenantId: ctx.tenantId, userId: ctx.user.id, purpose: input.purpose, status: "REVOKED" });
    return { success: true, purpose: input.purpose };
  }),

  /** Authenticated self-service without requiring a selected tenant. publicPolicy authenticates every non-OPEN_PATH. */
  accountExperience: publicProcedure.query(async ({ ctx }) => {
    const user = ctx.user!;
    const db = await requireDb();
    const preferences = await db.execute(sql`
      SELECT theme, language, push_notifications, do_not_disturb, out_of_office,
             out_of_office_until, camera_capture_enabled, offline_shell_enabled,
             local_file_access_enabled, beta_channel, app_icon_variant
      FROM user_experience_preferences WHERE user_id = ${user.id} LIMIT 1
    `);
    const workspaces = await db.execute(sql`
      SELECT tm.tenant_id, tm.tenant_role, tm.status,
             COALESCE(tr.legal_name, tm.tenant_id) AS tenant_name
      FROM tenant_memberships tm
      LEFT JOIN tenant_registrations tr ON tr.tenant_id = tm.tenant_id
      WHERE tm.user_open_id = ${user.openId}
      ORDER BY CASE WHEN tm.status = 'active' THEN 0 ELSE 1 END, tm.created_at DESC
      LIMIT 50
    `);
    const devices = await db.execute(sql`
      SELECT id, device_info, expires_at, revoked, created_at
      FROM sessions WHERE user_id = ${user.id} ORDER BY created_at DESC LIMIT 20
    `);
    const closure = await db.execute(sql`
      SELECT id, status, reason, requested_at
      FROM account_closure_requests
      WHERE user_id = ${user.id} AND status = 'PENDING'
      ORDER BY requested_at DESC LIMIT 1
    `);
    const pref = preferences.rows[0] as Record<string, unknown> | undefined;
    return {
      profile: { id: user.id, name: user.name ?? null, email: user.email ?? null, role: user.role, lastSignedIn: user.lastSignedIn ?? null },
      preferences: {
        theme: String(pref?.theme ?? "system"), language: String(pref?.language ?? "ar"),
        pushNotifications: Boolean(pref?.push_notifications ?? false), doNotDisturb: Boolean(pref?.do_not_disturb ?? false),
        outOfOffice: Boolean(pref?.out_of_office ?? false), outOfOfficeUntil: pref?.out_of_office_until ?? null,
        cameraCaptureEnabled: Boolean(pref?.camera_capture_enabled ?? false), offlineShellEnabled: Boolean(pref?.offline_shell_enabled ?? false),
        localFileAccessEnabled: Boolean(pref?.local_file_access_enabled ?? false), betaChannel: Boolean(pref?.beta_channel ?? false),
        appIconVariant: String(pref?.app_icon_variant ?? "primary"),
      },
      workspaces: workspaces.rows, devices: devices.rows, pendingClosure: closure.rows[0] ?? null, secretValuesIncluded: false,
      multiWorkspaceSwitchingEnabled: false,
    };
  }),

  updateAccountExperience: publicProcedure.input(z.object({
    theme: themePreference.optional(), language: languagePreference.optional(), pushNotifications: z.boolean().optional(),
    doNotDisturb: z.boolean().optional(), outOfOffice: z.boolean().optional(), outOfOfficeUntil: z.string().datetime().nullable().optional(),
    cameraCaptureEnabled: z.boolean().optional(), offlineShellEnabled: z.boolean().optional(), localFileAccessEnabled: z.boolean().optional(),
    betaChannel: z.boolean().optional(), appIconVariant: iconPreference.optional(),
  })).mutation(async ({ ctx, input }) => {
    const user = ctx.user!; const db = await requireDb();
    await db.execute(sql`
      INSERT INTO user_experience_preferences
        (user_id, theme, language, push_notifications, do_not_disturb, out_of_office, out_of_office_until,
         camera_capture_enabled, offline_shell_enabled, local_file_access_enabled, beta_channel, app_icon_variant, updated_at)
      VALUES
        (${user.id}, ${input.theme ?? "system"}, ${input.language ?? "ar"}, ${input.pushNotifications ?? false},
         ${input.doNotDisturb ?? false}, ${input.outOfOffice ?? false}, ${input.outOfOfficeUntil ? new Date(input.outOfOfficeUntil) : null},
         ${input.cameraCaptureEnabled ?? false}, ${input.offlineShellEnabled ?? false}, ${input.localFileAccessEnabled ?? false},
         ${input.betaChannel ?? false}, ${input.appIconVariant ?? "primary"}, NOW())
      ON CONFLICT (user_id) DO UPDATE SET
        theme = COALESCE(${input.theme ?? null}, user_experience_preferences.theme),
        language = COALESCE(${input.language ?? null}, user_experience_preferences.language),
        push_notifications = COALESCE(${input.pushNotifications ?? null}, user_experience_preferences.push_notifications),
        do_not_disturb = COALESCE(${input.doNotDisturb ?? null}, user_experience_preferences.do_not_disturb),
        out_of_office = COALESCE(${input.outOfOffice ?? null}, user_experience_preferences.out_of_office),
        out_of_office_until = CASE WHEN ${input.outOfOfficeUntil !== undefined} THEN ${input.outOfOfficeUntil ? new Date(input.outOfOfficeUntil) : null} ELSE user_experience_preferences.out_of_office_until END,
        camera_capture_enabled = COALESCE(${input.cameraCaptureEnabled ?? null}, user_experience_preferences.camera_capture_enabled),
        offline_shell_enabled = COALESCE(${input.offlineShellEnabled ?? null}, user_experience_preferences.offline_shell_enabled),
        local_file_access_enabled = COALESCE(${input.localFileAccessEnabled ?? null}, user_experience_preferences.local_file_access_enabled),
        beta_channel = COALESCE(${input.betaChannel ?? null}, user_experience_preferences.beta_channel),
        app_icon_variant = COALESCE(${input.appIconVariant ?? null}, user_experience_preferences.app_icon_variant), updated_at = NOW()
    `);
    return { success: true } as const;
  }),

  requestAccountClosure: publicProcedure.input(z.object({ reason: z.string().trim().max(1000).optional() })).mutation(async ({ ctx, input }) => {
    const user = ctx.user!; const db = await requireDb();
    await db.execute(sql`
      INSERT INTO account_closure_requests (user_id, tenant_id, reason, status)
      VALUES (${user.id}, ${user.tenantId ?? null}, ${input.reason ?? null}, 'PENDING')
      ON CONFLICT (user_id) WHERE status = 'PENDING' DO UPDATE SET reason = EXCLUDED.reason, requested_at = NOW()
    `);
    return { success: true, deletionPerformed: false, status: "PENDING" as const };
  }),
  cancelAccountClosure: publicProcedure.mutation(async ({ ctx }) => {
    const user = ctx.user!; const db = await requireDb();
    await db.execute(sql`UPDATE account_closure_requests SET status = 'CANCELLED', reviewed_at = NOW() WHERE user_id = ${user.id} AND status = 'PENDING'`);
    return { success: true, deletionPerformed: false } as const;
  }),
  createSupportRequest: publicProcedure.input(z.object({ subject: z.string().trim().min(3).max(180), message: z.string().trim().min(5).max(5000) })).mutation(async ({ ctx, input }) => {
    const user = ctx.user!; const db = await requireDb();
    const result = await db.execute(sql`INSERT INTO account_support_requests (user_id, tenant_id, subject, message) VALUES (${user.id}, ${user.tenantId ?? null}, ${input.subject}, ${input.message}) RETURNING id, status, created_at`);
    return result.rows[0] ?? { status: "OPEN" };
  }),

  signatureRequests: tenantProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const result = await db.execute(sql`SELECT id, title, recipient_name, recipient_email, document_reference, status, expires_at, signed_at, created_at FROM document_signature_requests WHERE tenant_id = ${ctx.tenantId} AND requested_by = ${ctx.user.id} ORDER BY created_at DESC LIMIT 100`);
    return result.rows;
  }),
  createSignatureDraft: tenantProcedure.input(z.object({
    title: z.string().trim().min(2).max(240), recipientName: z.string().trim().max(180).optional(), recipientEmail: z.string().email().max(320).optional(),
    documentReference: z.string().trim().max(240).optional(), expiresAt: z.string().datetime().optional(),
  })).mutation(async ({ ctx, input }) => {
    const db = await requireDb();
    const result = await db.execute(sql`
      INSERT INTO document_signature_requests (tenant_id, requested_by, title, recipient_name, recipient_email, document_reference, expires_at, status)
      VALUES (${ctx.tenantId}, ${ctx.user.id}, ${input.title}, ${input.recipientName ?? null}, ${input.recipientEmail ?? null}, ${input.documentReference ?? null}, ${input.expiresAt ? new Date(input.expiresAt) : null}, 'DRAFT')
      RETURNING id, status, created_at
    `);
    return { ...(result.rows[0] ?? {}), externalSendPerformed: false };
  }),

  controlPlaneStatus: platformOwnerProcedure.query(async () => {
    const db = await requireDb();
    let ai = { providers: 0, activeProviders: 0, requests30d: 0, tokens30d: 0, costSar30d: 0 };
    let connectors = { total: 0, approvedReadOnly: 0 };
    try {
      const providers = await db.execute(sql`SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE is_active = true)::int AS active FROM ai_providers`);
      const usage = await db.execute(sql`SELECT COUNT(*)::int AS requests, COALESCE(SUM(total_tokens), 0)::bigint AS tokens, COALESCE(SUM(cost_sar), 0)::numeric AS cost FROM ai_usage_log WHERE created_at >= NOW() - INTERVAL '30 days'`);
      const p = providers.rows[0] as any; const u = usage.rows[0] as any;
      ai = { providers: Number(p?.total ?? 0), activeProviders: Number(p?.active ?? 0), requests30d: Number(u?.requests ?? 0), tokens30d: Number(u?.tokens ?? 0), costSar30d: Number(u?.cost ?? 0) };
    } catch { /* unavailable metrics remain zero only because the aggregate source is absent; UI labels them as server measurement */ }
    try {
      const result = await db.execute(sql`SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE state = 'APPROVED_READ_ONLY')::int AS approved FROM retail_connector_contracts`);
      const row = result.rows[0] as any; connectors = { total: Number(row?.total ?? 0), approvedReadOnly: Number(row?.approved ?? 0) };
    } catch { /* optional migration not present */ }
    let agentCount = 0; try { agentCount = listPrivateSourceBoundAgents().length; } catch { agentCount = 0; }
    const relevanceConfigured = configured(process.env.RELEVANCE_AI_API_KEY) || configured(process.env.RELEVANCE_AI_PROJECT_ID);
    const apertureConfigured = configured(process.env.HRB_APERTURE_GATEWAY_URL) || configured(process.env.APERTURE_GATEWAY_URL);
    const tailscaleConfigured = configured(process.env.TAILSCALE_AUTHKEY) || configured(process.env.TAILSCALE_API_KEY);
    const n8nConfigured = configured(process.env.HRB_N8N_AI_ROUTER_URL) || configured(process.env.HRB_OWNER_EXECUTION_N8N_URL);
    return {
      checkedAt: new Date().toISOString(), ai, agents: { registered: agentCount }, connectors,
      observability: getObservabilitySnapshot(),
      runtime: {
        uptimeSeconds: Math.round(process.uptime()),
        memoryRssMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
        heapUsedMb: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
        nodeVersion: process.version,
      },
      stack: [
        { id: "hrb", name: "HRB", role: "COMMAND_AND_CANONICAL_DATA", status: "BUILT" },
        { id: "n8n", name: "n8n", role: "AUTOMATION", status: n8nConfigured ? "CONFIGURED_REQUIRES_HEALTH_CHECK" : "BUILT_NOT_RUNTIME_PROVEN" },
        { id: "relevance", name: "Relevance AI", role: "OPTIONAL_AGENT_WORKFORCE", status: relevanceConfigured ? "CONFIGURED_REQUIRES_HEALTH_CHECK" : "NOT_CONFIGURED" },
        { id: "aperture", name: "Aperture", role: "OPTIONAL_AI_GATEWAY_OBSERVABILITY", status: apertureConfigured ? "CONFIGURED_REQUIRES_HEALTH_CHECK" : "NOT_CONFIGURED" },
        { id: "github", name: "GitHub", role: "CANONICAL_SOURCE_HISTORY", status: process.env.HRB_GITHUB_EXECUTION_ENABLED === "true" ? "CONFIGURED_REQUIRES_HEALTH_CHECK" : "SOURCE_ONLY" },
        { id: "tailscale", name: "Tailscale", role: "PRIVATE_NETWORK", status: tailscaleConfigured ? "CONFIGURED_REQUIRES_HEALTH_CHECK" : "NOT_CONFIGURED_IN_RUNTIME" },
        { id: "codex", name: "Codex", role: "ENGINEERING_EXECUTOR", status: "EXTERNAL_TOOL" },
        { id: "manus", name: "Manus", role: "RESEARCH_AND_EXECUTION", status: "EXTERNAL_TOOL" },
      ],
      secretValuesIncluded: false, externalHealthChecksPerformed: false, realDataReadsPerformed: false,
    };
  }),

  notifyOwner: platformOwnerProcedure.input(z.object({ title: z.string().min(1, "title is required"), content: z.string().min(1, "content is required") })).mutation(async ({ input }) => ({ success: await notifyOwner(input) }) as const),
});
