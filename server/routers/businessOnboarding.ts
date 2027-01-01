import { createHash, randomBytes, randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { recordAuditEvent } from "../auth/auditRecorder";
import { RBAC_MODULES } from "../auth/rbac";
import {
  admittedEnterpriseProcedure,
  platformOwnerProcedure,
  router,
  tenantProcedure,
} from "../_core/trpc";
import { evaluateLegalDataAdmission } from "../_core/legalDataAdmission";
import { getDb } from "../db";

import { TRIAL_TERMS_AR, TRIAL_TERMS_VERSION } from "@shared/trialTerms";
import { SUBSCRIBER_TRIAL_DAYS as TRIAL_DAYS } from "../_core/subscriberProvisioning";
import { effectiveSubscription, type SubscriptionRow } from "../_core/subscriptionState";
import { microsoftLoginConfigured } from "../_core/microsoftOAuth";
import { identityClientId } from "../auth/googleIdentity";
import { googleOAuth, appleOAuth } from "../auth/oauth-adapters";
import { emailConfigured } from "../auth/mailDelivery";
import { phoneReady } from "../auth/phoneLogin";

function channel(provider: string, configured: boolean) {
  return { provider, state: configured ? "CONFIGURED" as const : "EXTERNAL_GATE" as const };
}

function canStartTrial(user: { role?: string }, row: Record<string, unknown> | undefined) {
  return user.role === "admin" && !!row && row.account_type === "business" &&
    row.status === null && !row.trial_started_at && !row.trial_ends_at &&
    (!row.activation_status || row.activation_status === "EXPLORING");
}

const sourceMethods = [
  "API", "READ_ONLY_DB", "CSV", "EXCEL", "SFTP", "WEBHOOK", "LOCAL_AGENT",
  "POS", "ACCOUNTING", "BACKUP", "PASSPORT", "MANUAL", "DOCUMENT", "GPS_IOT", "CAMERA_NVR",
] as const;
const prefillMethods = ["QR", "BARCODE", "COMMERCIAL_REGISTRATION", "DOCUMENT", "OFFICIAL_CONNECTOR", "MANUAL"] as const;
const credentialTypes = [
  "COMMERCIAL_REGISTRATION", "MUNICIPAL_LICENSE", "VAT", "IQAMA", "WORK_PERMIT",
  "DRIVING_LICENSE", "HEALTH_CERTIFICATE", "VEHICLE_REGISTRATION", "INSURANCE",
  "PROFESSIONAL_PERMIT", "OTHER",
] as const;

const DEFAULT_ROLE_TEMPLATES = [
  ["business_owner", "Business Owner", ["dashboard", "settings", "admin", "reports", "integrations", "ai_services", "ai_services_prepare", "ai_services_execute", "ai_services_approve"]],
  ["general_manager", "General Manager", ["dashboard", "fleet", "inventory", "accounting", "hr", "reports", "ai_services", "ai_services_prepare", "ai_services_execute"]],
  ["branch_manager", "Branch Manager", ["dashboard", "fleet", "inventory", "hr", "reports", "ai_services", "ai_services_prepare"]],
  ["accountant", "Accountant", ["accounting", "reports"]],
  ["finance_manager", "Finance Manager", ["accounting", "reports", "analytics"]],
  ["cashier", "Cashier", ["retail", "dashboard"]],
  ["inventory_manager", "Inventory Manager", ["inventory", "warehouse", "reports"]],
  ["camera_monitor", "Camera Monitor", ["dashboard", "monitoring", "alerts"]],
  ["warehouse_manager", "Warehouse Manager", ["inventory", "warehouse", "purchasing", "reports"]],
  ["warehouse_worker", "Warehouse Worker", ["inventory", "warehouse"]],
  ["purchasing_manager", "Purchasing Manager", ["purchasing", "inventory", "reports"]],
  ["hr_manager", "HR Manager", ["hr", "reports"]],
  ["employee", "Employee", ["dashboard"]],
  ["driver", "Driver", ["fleet", "tracking"]],
  ["auditor", "Auditor", ["reports", "analytics", "dashboard"]],
  ["read_only", "Read Only", ["dashboard"]],
] as const;

const scopeRulesSchema = z.record(
  z.string().min(1).max(64),
  z.array(z.string().min(1).max(128)).max(100),
).default({});

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function shortCode(): string {
  return randomBytes(6).toString("base64url").toUpperCase().slice(0, 10);
}

function setupStepForSourceMethod(sourceMethod: string): string {
  if (sourceMethod === "ACCOUNTING") return "ACCOUNTING";
  if (sourceMethod === "POS") return "POS_CASHIERS";
  if (sourceMethod === "GPS_IOT") return "VEHICLES_GPS";
  if (sourceMethod === "CAMERA_NVR") return "CAMERAS";
  if (["CSV", "EXCEL", "READ_ONLY_DB", "BACKUP"].includes(sourceMethod)) return "INVENTORY";
  return "EXTERNAL_INTEGRATIONS";
}

function requireTenantAdmin(ctx: { user: { id: number; role?: string } | null | undefined }) {
  if (!ctx.user || ctx.user.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "BUSINESS_ADMIN_REQUIRED" });
  }
  return ctx.user;
}

async function dbOrThrow() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
  return db;
}

async function audit(
  tenantId: string,
  actorId: number,
  action: string,
  subjectType: string,
  subjectRef: string | null,
  detail: Record<string, unknown>,
) {
  const db = await dbOrThrow();
  await db.execute(sql`
    INSERT INTO business_onboarding_audit_log
      (tenant_id, action, actor_id, correlation_id, subject_type, subject_ref, detail)
    VALUES
      (${tenantId}, ${action}, ${actorId}, ${randomUUID()}, ${subjectType}, ${subjectRef}, ${JSON.stringify(detail)}::jsonb)
  `);
}

async function ensureDefaultTemplates(tenantId: string, actorId: number) {
  const db = await dbOrThrow();
  for (const [roleKey, displayName, permissions] of DEFAULT_ROLE_TEMPLATES) {
    await db.execute(sql`
      INSERT INTO business_role_templates
        (template_id, tenant_id, role_key, display_name, permissions, scope_rules, is_system_template, created_by, updated_by)
      VALUES
        (${randomUUID()}, ${tenantId}, ${roleKey}, ${displayName}, ${JSON.stringify(permissions)}::jsonb, '{}'::jsonb, true, ${actorId}, ${actorId})
      ON CONFLICT DO NOTHING
    `);
  }
}

const activationSteps = [
  "BUSINESS_IDENTITY", "ACCOUNTING", "INVENTORY", "CUSTOMERS_SUPPLIERS", "USERS_EMPLOYEES",
  "POS_CASHIERS",   "LICENSES_COMPLIANCE", "VEHICLES_GPS", "CAMERAS", "EXTERNAL_INTEGRATIONS",

] as const;

export const businessOnboardingRouter = router({
  /** Truthful entry state: channel names do not mean an external identity provider is configured. */
  entryPolicy: tenantProcedure.query(async ({ ctx }) => {
    const [admission, microsoft, phone, whatsapp] = await Promise.all([
      evaluateLegalDataAdmission(ctx.tenantId), microsoftLoginConfigured(), phoneReady(), phoneReady("whatsapp"),
    ]);
    return {
      levels: ["QUICK_LOGIN", "EXPLORATION", "REAL_BUSINESS_ACTIVATION"] as const,
      channels: [
        channel("GOOGLE", !!identityClientId() || googleOAuth.isConfigured()),
        channel("MICROSOFT", microsoft),
        channel("APPLE", appleOAuth.isConfigured()),
        channel("EMAIL", emailConfigured()),
        channel("MOBILE", phone),
        channel("WHATSAPP", whatsapp),
      ],
      trial: { durationDays: TRIAL_DAYS, separateTrialDatabase: false, tenantMode: "LIVE" },
      legalAdmission: admission,
    };
  }),

  journey: tenantProcedure.query(async ({ ctx }) => {
    const db = await dbOrThrow();
    const journey = await db.execute(sql`
      SELECT j.entry_level, j.activation_status, j.trial_started_at, j.trial_ends_at,
             j.business_verified_at, s.status, s.trial_end,
             COALESCE(t.settings #>> '{profile,accountType}', 'business') AS account_type
      FROM tenants t
      LEFT JOIN business_activation_journeys j ON j.tenant_id = t.id
      LEFT JOIN tenant_subscriptions s ON s.tenant_id = t.id
      WHERE t.id = ${ctx.tenantId} AND t.is_active IS TRUE LIMIT 1
    `);
    const current = journey.rows[0];
    if (!current) throw new TRPCError({ code: "FORBIDDEN", message: "يلزم حساب منشأة نشط" });
    const subscription = effectiveSubscription(current.status ? current as SubscriptionRow : undefined);
    const identity = await db.execute(sql`
      SELECT t.name AS tenant_name, r.legal_name, r.verification_status,
             (r.commercial_registration_hash IS NOT NULL) AS commercial_registration_on_file,
             r.updated_at
      FROM tenants t
      LEFT JOIN tenant_registrations r ON r.tenant_id = t.id
      WHERE t.id = ${ctx.tenantId}
      LIMIT 1
    `);
    const sourceMirrors = await db.execute(sql`
      SELECT connection_state, count(*)::int AS count
      FROM source_mirror_connections WHERE tenant_id = ${ctx.tenantId} AND disabled_at IS NULL
      GROUP BY connection_state
    `);
    const progress = await db.execute(sql`
      SELECT step_code, state, summary, evidence_ref, updated_at
      FROM tenant_setup_progress WHERE tenant_id = ${ctx.tenantId}
    `);
    const progressByStep = new Map((progress.rows as Array<{ step_code?: unknown; state?: unknown; summary?: unknown; evidence_ref?: unknown; updated_at?: unknown }>).map((row) => [String(row.step_code), row]));
    const admission = await evaluateLegalDataAdmission(ctx.tenantId);
    return {
      journey: current.activation_status ? current : null,
      subscription: { ...subscription, canStart: canStartTrial(ctx.user, current) },
      individual: current.account_type === "individual",
      identity: identity.rows[0] ?? null,
      steps: activationSteps.map((step, order) => {
        const item = progressByStep.get(step);
        return { step, order: order + 1, state: String(item?.state ?? "NOT_STARTED"), summary: item?.summary ?? {}, evidenceRef: item?.evidence_ref ?? null, updatedAt: item?.updated_at ?? null };
      }),
      sourceMirrorStates: sourceMirrors.rows,
      legalAdmission: admission,
      realDataAllowed: admission.allowed,
    };
  }),

  // New subscribers already have a trial. This action is only for legacy
  // business workspaces with no subscription or previous trial window.
  startTrialActivation: tenantProcedure
    .input(z.object({ termsAccepted: z.literal(true), termsVersion: z.literal(TRIAL_TERMS_VERSION) }).strict())
    .mutation(async ({ ctx, input }) => {
      const actor = requireTenantAdmin(ctx);
      const db = await dbOrThrow();
      const unavailable = () => new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "لا يمكن بدء تجربة أخرى. راجع حالة الاشتراك.",
      });
      return db.transaction(async tx => {
        // Serialize first requests even when there is no subscription row yet.
        const tenant = await tx.execute(sql`
          SELECT COALESCE(settings #>> '{profile,accountType}', 'business') AS account_type
          FROM tenants WHERE id = ${ctx.tenantId} AND is_active IS TRUE FOR UPDATE
        `);
        if (!tenant.rows[0]) throw unavailable();
        const subscription = await tx.execute(sql`
          SELECT status, trial_end FROM tenant_subscriptions WHERE tenant_id = ${ctx.tenantId} FOR UPDATE
        `);
        const row = subscription.rows[0] as SubscriptionRow | undefined;
        const current = await tx.execute(sql`
          SELECT activation_status, trial_started_at, trial_ends_at
          FROM business_activation_journeys WHERE tenant_id = ${ctx.tenantId} FOR UPDATE
        `);
        const prior = current.rows[0];
        if (row?.status === "TRIAL" && effectiveSubscription(row).entitled &&
            prior?.activation_status === "TRIAL_ACTIVE") {
          return { status: "TRIAL_ACTIVE" as const, durationDays: TRIAL_DAYS, idempotent: true };
        }
        if (row || !canStartTrial(actor, { ...tenant.rows[0], ...prior, status: null })) throw unavailable();
        const created = await tx.execute(sql`
          INSERT INTO tenant_subscriptions
            (tenant_id, plan_code, status, trial_start, trial_end, activated_at, auto_renew)
          VALUES
            (${ctx.tenantId}, 'FULL_PLATFORM_TRIAL', 'TRIAL', now(), now() + (${TRIAL_DAYS} * interval '1 day'), now(), false)
          ON CONFLICT (tenant_id) DO NOTHING RETURNING tenant_id
        `);
        if (!created.rows.length) throw unavailable();
        const activated = await tx.execute(sql`
          INSERT INTO business_activation_journeys
            (tenant_id, entry_level, activation_status, trial_started_at, trial_ends_at, created_by, updated_by)
          SELECT tenant_id, 'REAL_BUSINESS_ACTIVATION', 'TRIAL_ACTIVE', trial_start, trial_end, ${actor.id}, ${actor.id}
          FROM tenant_subscriptions WHERE tenant_id = ${ctx.tenantId}
          ON CONFLICT (tenant_id) DO UPDATE SET
            entry_level = EXCLUDED.entry_level, activation_status = EXCLUDED.activation_status,
            trial_started_at = EXCLUDED.trial_started_at, trial_ends_at = EXCLUDED.trial_ends_at,
            updated_by = EXCLUDED.updated_by, updated_at = now()
          WHERE business_activation_journeys.activation_status = 'EXPLORING'
            AND business_activation_journeys.trial_started_at IS NULL AND business_activation_journeys.trial_ends_at IS NULL
          RETURNING tenant_id
        `);
        if (!activated.rows.length) throw unavailable();
        await tx.execute(sql`
          INSERT INTO business_onboarding_audit_log
            (tenant_id, action, actor_id, correlation_id, subject_type, subject_ref, detail)
          VALUES (${ctx.tenantId}, 'TRIAL_ACTIVATION_STARTED', ${actor.id}, ${randomUUID()}, 'TENANT', ${ctx.tenantId},
            ${JSON.stringify({ durationDays: TRIAL_DAYS, trialAcceptance: { accepted: true, version: input.termsVersion,
              acceptedAt: new Date().toISOString(), text: TRIAL_TERMS_AR } })}::jsonb)
        `);
        return { status: "TRIAL_ACTIVE" as const, durationDays: TRIAL_DAYS, idempotent: false };
      });
    }),

  /**
   * Records the organisation identity for verification without opening the real-data gate.
   * The commercial registration is hashed before persistence and is never returned or audited raw.
   */
  submitBusinessIdentity: tenantProcedure
    .input(z.object({
      legalName: z.string().trim().min(2).max(255),
      commercialRegistration: z.string().trim().min(2).max(128).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const actor = requireTenantAdmin(ctx);
      const db = await dbOrThrow();
      const registrationHash = input.commercialRegistration ? hash(input.commercialRegistration) : null;
      const evidence = {
        source: input.commercialRegistration ? "COMMERCIAL_REGISTRATION" : "MANUAL",
        commercialRegistrationOnFile: Boolean(input.commercialRegistration),
        submittedAt: new Date().toISOString(),
      };

      const registration = await db.transaction(async (tx) => {
        const current = await tx.execute(sql`
          SELECT verification_status
          FROM tenant_registrations
          WHERE tenant_id = ${ctx.tenantId}
          FOR UPDATE
        `);
        const currentStatus = String(current.rows[0]?.verification_status ?? "");
        if (["VERIFYING", "VERIFIED", "SUSPENDED"].includes(currentStatus)) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "BUSINESS_IDENTITY_LOCKED_AFTER_SUBMISSION" });
        }

        const saved = await tx.execute(sql`
          INSERT INTO tenant_registrations
            (tenant_id, legal_name, commercial_registration_hash, verification_status, evidence)
          VALUES
            (${ctx.tenantId}, ${input.legalName}, ${registrationHash}, 'PENDING', ${JSON.stringify(evidence)}::jsonb)
          ON CONFLICT (tenant_id) DO UPDATE SET
            legal_name = EXCLUDED.legal_name,
            commercial_registration_hash = COALESCE(EXCLUDED.commercial_registration_hash, tenant_registrations.commercial_registration_hash),
            verification_status = 'PENDING',
            verified_at = NULL,
            verified_by = NULL,
            evidence = tenant_registrations.evidence || EXCLUDED.evidence,
            updated_at = now()
          WHERE tenant_registrations.verification_status IN ('PENDING', 'REJECTED')
          RETURNING legal_name, verification_status,
                    (commercial_registration_hash IS NOT NULL) AS commercial_registration_on_file
        `);

        if (!saved.rows.length) throw new TRPCError({
          code: "PRECONDITION_FAILED", message: "BUSINESS_IDENTITY_LOCKED_AFTER_SUBMISSION",
        });
        await tx.execute(sql`
          INSERT INTO legal_data_admissions (tenant_id, status, evidence)
          VALUES (${ctx.tenantId}, 'LOCKED', '{"identitySubmission":"PENDING"}'::jsonb)
          ON CONFLICT (tenant_id) DO NOTHING
        `);

        await tx.execute(sql`
          INSERT INTO tenant_setup_progress
            (tenant_id, step_code, state, summary, updated_by)
          VALUES
            (${ctx.tenantId}, 'BUSINESS_IDENTITY', 'DISCOVERED',
             ${JSON.stringify({ legalNameOnFile: true, commercialRegistrationOnFile: Boolean(input.commercialRegistration), verificationStatus: "PENDING" })}::jsonb,
             ${actor.id})
          ON CONFLICT (tenant_id, step_code) DO UPDATE SET
            state = CASE
              WHEN tenant_setup_progress.state IN ('NOT_STARTED', 'NEEDS_ATTENTION') THEN 'DISCOVERED'
              ELSE tenant_setup_progress.state
            END,
            summary = EXCLUDED.summary,
            updated_by = EXCLUDED.updated_by,
            updated_at = now()
        `);

        return saved.rows[0] as {
          legal_name: string;
          verification_status: string;
          commercial_registration_on_file: boolean;
        };
      });

      await audit(ctx.tenantId, actor.id, "BUSINESS_IDENTITY_SUBMITTED", "TENANT", ctx.tenantId, {
        commercialRegistrationOnFile: registration.commercial_registration_on_file,
        verificationStatus: registration.verification_status,
      });
      return {
        legalName: registration.legal_name,
        verificationStatus: registration.verification_status,
        commercialRegistrationOnFile: registration.commercial_registration_on_file,
        realDataAllowed: false,
      };
    }),

  /** The raw identifier is deliberately never persisted in this prefill request. */
  requestBusinessPrefill: tenantProcedure
    .input(z.object({ identifierType: z.enum(prefillMethods), identifier: z.string().trim().min(2).max(256) }))
    .mutation(async ({ ctx, input }) => {
      const actor = requireTenantAdmin(ctx);
      const db = await dbOrThrow();
      const requestId = randomUUID();
      await db.execute(sql`
        INSERT INTO business_prefill_requests
          (request_id, tenant_id, identifier_type, identifier_hash, source_method, requested_by)
        VALUES
          (${requestId}, ${ctx.tenantId}, ${input.identifierType}, ${hash(input.identifier)}, ${input.identifierType}, ${actor.id})
      `);
      await audit(ctx.tenantId, actor.id, "BUSINESS_PREFILL_REQUESTED", "PREFILL_REQUEST", requestId, {
        identifierType: input.identifierType, sourceState: "PREFILL_PENDING_CONFIRMATION",
      });
      return { requestId, status: "PREFILL_PENDING_CONFIRMATION" as const, externalLookupPerformed: false };
    }),

  listRoleTemplates: tenantProcedure.query(async ({ ctx }) => {
    const db = await dbOrThrow();
    const [result, activityConfig] = await Promise.all([
      db.execute(sql`
        SELECT template_id, role_key, display_name, permissions, scope_rules, is_system_template, is_enabled, disabled_at
        FROM business_role_templates
        WHERE tenant_id = ${ctx.tenantId}
        ORDER BY is_system_template DESC, display_name ASC
      `),
      db.execute(sql`
        SELECT role_template_keys
        FROM tenant_sector_template_configs
        WHERE tenant_id = ${ctx.tenantId} AND archived_at IS NULL
        LIMIT 1
      `),
    ]);
    const rawKeys = (activityConfig.rows[0] as { role_template_keys?: unknown } | undefined)?.role_template_keys;
    const configuredKeys = new Set(
      Array.isArray(rawKeys) ? rawKeys.filter((value): value is string => typeof value === "string") : [],
    );
    if (configuredKeys.size === 0) return result.rows;
    return result.rows.filter((row) => {
      const role = row as { role_key?: unknown; is_system_template?: unknown };
      return role.is_system_template !== true || configuredKeys.has(String(role.role_key ?? ""));
    });
  }),

  seedRoleTemplates: tenantProcedure.mutation(async ({ ctx }) => {
    const actor = requireTenantAdmin(ctx);
    await ensureDefaultTemplates(ctx.tenantId, actor.id);
    await audit(ctx.tenantId, actor.id, "ROLE_TEMPLATES_SEEDED", "TENANT", ctx.tenantId, { count: DEFAULT_ROLE_TEMPLATES.length });
    return { createdOrPreserved: DEFAULT_ROLE_TEMPLATES.length };
  }),

  createCustomRole: admittedEnterpriseProcedure("settings", "settings")
    .input(z.object({
      roleKey: z.string().trim().regex(/^[a-z][a-z0-9_]{1,62}$/),
      displayName: z.string().trim().min(2).max(128),
      permissions: z.array(z.enum(RBAC_MODULES)).min(1).max(RBAC_MODULES.length),
      scopeRules: scopeRulesSchema,
    }))
    .mutation(async ({ ctx, input }) => {
      const actor = requireTenantAdmin(ctx);
      if (input.roleKey === "platform_owner") throw new TRPCError({ code: "FORBIDDEN", message: "PLATFORM_OWNER_ROLE_RESERVED" });
      const db = await dbOrThrow();
      const templateId = randomUUID();
      await db.execute(sql`
        INSERT INTO business_role_templates
          (template_id, tenant_id, role_key, display_name, permissions, scope_rules, created_by, updated_by)
        VALUES
          (${templateId}, ${ctx.tenantId}, ${input.roleKey}, ${input.displayName}, ${JSON.stringify(input.permissions)}::jsonb, ${JSON.stringify(input.scopeRules)}::jsonb, ${actor.id}, ${actor.id})
      `);
      await audit(ctx.tenantId, actor.id, "CUSTOM_ROLE_CREATED", "ROLE_TEMPLATE", templateId, { roleKey: input.roleKey });
      return { templateId };
    }),

  disableRoleTemplate: admittedEnterpriseProcedure("settings", "settings")
    .input(z.object({ templateId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const actor = requireTenantAdmin(ctx);
      const db = await dbOrThrow();
      const result = await db.execute(sql`
        UPDATE business_role_templates
        SET is_enabled = false, disabled_at = now(), disabled_by = ${actor.id}, updated_by = ${actor.id}, updated_at = now()
        WHERE tenant_id = ${ctx.tenantId} AND template_id = ${input.templateId} AND disabled_at IS NULL
        RETURNING template_id
      `);
      if (result.rows.length !== 1) throw new TRPCError({ code: "NOT_FOUND", message: "ROLE_TEMPLATE_NOT_FOUND" });
      await audit(ctx.tenantId, actor.id, "ROLE_TEMPLATE_DISABLED", "ROLE_TEMPLATE", input.templateId, {});
      return { success: true };
    }),

  updateCustomRole: admittedEnterpriseProcedure("settings", "settings")
    .input(z.object({
      templateId: z.string().uuid(),
      displayName: z.string().trim().min(2).max(128),
      permissions: z.array(z.enum(RBAC_MODULES)).min(1).max(RBAC_MODULES.length),
      scopeRules: scopeRulesSchema,
    }))
    .mutation(async ({ ctx, input }) => {
      const actor = requireTenantAdmin(ctx);
      const db = await dbOrThrow();
      const updated = await db.execute(sql`
        UPDATE business_role_templates
        SET display_name = ${input.displayName}, permissions = ${JSON.stringify(input.permissions)}::jsonb,
            scope_rules = ${JSON.stringify(input.scopeRules)}::jsonb, updated_by = ${actor.id}, updated_at = now()
        WHERE tenant_id = ${ctx.tenantId} AND template_id = ${input.templateId}
          AND is_system_template = false AND disabled_at IS NULL
        RETURNING template_id
      `);
      if (updated.rows.length !== 1) throw new TRPCError({ code: "NOT_FOUND", message: "CUSTOM_ROLE_NOT_FOUND" });
      await audit(ctx.tenantId, actor.id, "CUSTOM_ROLE_UPDATED", "ROLE_TEMPLATE", input.templateId, {});
      return { success: true };
    }),

  copyRoleTemplate: admittedEnterpriseProcedure("settings", "settings")
    .input(z.object({
      sourceTemplateId: z.string().uuid(),
      roleKey: z.string().trim().regex(/^[a-z][a-z0-9_]{1,62}$/),
      displayName: z.string().trim().min(2).max(128),
    }))
    .mutation(async ({ ctx, input }) => {
      const actor = requireTenantAdmin(ctx);
      if (input.roleKey === "platform_owner") throw new TRPCError({ code: "FORBIDDEN", message: "PLATFORM_OWNER_ROLE_RESERVED" });
      const db = await dbOrThrow();
      const source = await db.execute(sql`
        SELECT permissions, scope_rules FROM business_role_templates
        WHERE tenant_id = ${ctx.tenantId} AND template_id = ${input.sourceTemplateId} AND disabled_at IS NULL
        LIMIT 1
      `);
      const row = source.rows[0] as { permissions?: unknown; scope_rules?: unknown } | undefined;
      if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "ROLE_TEMPLATE_NOT_FOUND" });
      const templateId = randomUUID();
      await db.execute(sql`
        INSERT INTO business_role_templates
          (template_id, tenant_id, role_key, display_name, permissions, scope_rules, is_system_template, created_by, updated_by)
        VALUES
          (${templateId}, ${ctx.tenantId}, ${input.roleKey}, ${input.displayName}, ${JSON.stringify(row.permissions ?? [])}::jsonb, ${JSON.stringify(row.scope_rules ?? {})}::jsonb, false, ${actor.id}, ${actor.id})
      `);
      await audit(ctx.tenantId, actor.id, "ROLE_TEMPLATE_COPIED", "ROLE_TEMPLATE", templateId, { sourceTemplateId: input.sourceTemplateId });
      return { templateId };
    }),

  issueBusinessPassport: admittedEnterpriseProcedure("integrations", "integrations")
    .input(z.object({ expiresInMinutes: z.number().int().min(5).max(60).default(15) }))
    .mutation(async ({ ctx, input }) => {
      const actor = requireTenantAdmin(ctx);
      const db = await dbOrThrow();
      const passportId = randomUUID();
      const token = randomBytes(32).toString("base64url");
      const code = shortCode();
      await db.execute(sql`
        INSERT INTO business_passports
          (passport_id, tenant_id, short_code, token_hash, expires_at, issued_by)
        VALUES
          (${passportId}, ${ctx.tenantId}, ${code}, ${hash(token)}, now() + (${input.expiresInMinutes} * interval '1 minute'), ${actor.id})
      `);
      await audit(ctx.tenantId, actor.id, "BUSINESS_PASSPORT_ISSUED", "BUSINESS_PASSPORT", passportId, { expiresInMinutes: input.expiresInMinutes });
      return { passportId, shortCode: code, oneTimeToken: token, expiresInMinutes: input.expiresInMinutes };
    }),

  listSourceMirrors: admittedEnterpriseProcedure("integrations", "integrations").query(async ({ ctx }) => {
    const db = await dbOrThrow();
    const result = await db.execute(sql`
      SELECT connection_id, source_label, source_method, connection_state, access_mode, write_back_enabled,
             branch_refs, mapping_refs, import_config_refs, created_at
      FROM source_mirror_connections
      WHERE tenant_id = ${ctx.tenantId} AND disabled_at IS NULL
      ORDER BY created_at DESC
    `);
    return result.rows;
  }),

  registerSourceMirror: admittedEnterpriseProcedure("integrations", "integrations")
    .input(z.object({
      sourceLabel: z.string().trim().min(2).max(128),
      sourceMethod: z.enum(sourceMethods),
      sourceRegistryId: z.string().trim().min(1).max(128).optional(),
      branchRefs: z.array(z.string().trim().min(1).max(128)).max(100).default([]),
      mappingRefs: z.array(z.string().trim().min(1).max(128)).max(100).default([]),
      importConfigRefs: z.array(z.string().trim().min(1).max(128)).max(100).default([]),
    }))
    .mutation(async ({ ctx, input }) => {
      const actor = requireTenantAdmin(ctx);
      const db = await dbOrThrow();
      const connectionId = randomUUID();
      await db.execute(sql`
        INSERT INTO source_mirror_connections
          (connection_id, tenant_id, source_label, source_method, source_registry_id, branch_refs, mapping_refs, import_config_refs, created_by)
        VALUES
          (${connectionId}, ${ctx.tenantId}, ${input.sourceLabel}, ${input.sourceMethod}, ${input.sourceRegistryId ?? null}, ${JSON.stringify(input.branchRefs)}::jsonb, ${JSON.stringify(input.mappingRefs)}::jsonb, ${JSON.stringify(input.importConfigRefs)}::jsonb, ${actor.id})
      `);
      const progressStep = setupStepForSourceMethod(input.sourceMethod);
      await db.execute(sql`
        INSERT INTO tenant_setup_progress
          (tenant_id, step_code, state, source_mirror_connection_id, summary, updated_by)
        VALUES
          (${ctx.tenantId}, ${progressStep}, 'DISCOVERED', ${connectionId}::uuid, ${JSON.stringify({ sourceMethod: input.sourceMethod, sourceLabel: input.sourceLabel })}::jsonb, ${actor.id})
        ON CONFLICT (tenant_id, step_code) DO UPDATE SET
          source_mirror_connection_id = EXCLUDED.source_mirror_connection_id,
          state = CASE WHEN tenant_setup_progress.state = 'NOT_STARTED' THEN 'DISCOVERED' ELSE tenant_setup_progress.state END,
          summary = EXCLUDED.summary, updated_by = EXCLUDED.updated_by, updated_at = now()
      `);
      await audit(ctx.tenantId, actor.id, "SOURCE_MIRROR_REGISTERED", "SOURCE_MIRROR", connectionId, {
        sourceMethod: input.sourceMethod, progressStep, accessMode: "READ_ONLY", writeBackEnabled: false,
      });
      return { connectionId, connectionState: "DRAFT" as const, accessMode: "READ_ONLY" as const, writeBackEnabled: false };
    }),

  registerComplianceCredential: admittedEnterpriseProcedure("settings", "settings")
    .input(z.object({
      ownerEntityType: z.string().trim().min(2).max(48),
      ownerEntityRef: z.string().trim().min(1).max(128),
      credentialType: z.enum(credentialTypes),
      issuer: z.string().trim().min(2).max(255).optional(),
      reference: z.string().trim().min(2).max(255).optional(),
      expiresAt: z.string().date().optional(),
      sourceReference: z.string().trim().min(1).max(255).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const actor = requireTenantAdmin(ctx);
      const db = await dbOrThrow();
      const credentialId = randomUUID();
      await db.execute(sql`
        INSERT INTO compliance_credentials
          (credential_id, tenant_id, owner_entity_type, owner_entity_ref, credential_type, issuer, reference_hash, expires_at, source_reference, created_by)
        VALUES
          (${credentialId}, ${ctx.tenantId}, ${input.ownerEntityType}, ${input.ownerEntityRef}, ${input.credentialType}, ${input.issuer ?? null}, ${input.reference ? hash(input.reference) : null}, ${input.expiresAt ?? null}::date, ${input.sourceReference ?? null}, ${actor.id})
      `);
      await db.execute(sql`
        INSERT INTO tenant_setup_progress (tenant_id, step_code, state, summary, updated_by)
        VALUES (${ctx.tenantId}, 'LICENSES_COMPLIANCE', 'DISCOVERED', ${JSON.stringify({ credentialType: input.credentialType })}::jsonb, ${actor.id})
        ON CONFLICT (tenant_id, step_code) DO UPDATE SET
          state = CASE WHEN tenant_setup_progress.state = 'NOT_STARTED' THEN 'DISCOVERED' ELSE tenant_setup_progress.state END,
          summary = EXCLUDED.summary, updated_by = EXCLUDED.updated_by, updated_at = now()
      `);
      await audit(ctx.tenantId, actor.id, "COMPLIANCE_CREDENTIAL_REGISTERED", "COMPLIANCE_CREDENTIAL", credentialId, { credentialType: input.credentialType });
      return { credentialId, verificationState: "PENDING" as const };
    }),

  listComplianceAlerts: admittedEnterpriseProcedure("settings", "settings").query(async ({ ctx }) => {
    const db = await dbOrThrow();
    const result = await db.execute(sql`
      SELECT credential_id, credential_type, owner_entity_type, owner_entity_ref, expires_at,
        CASE
          WHEN expires_at IS NULL THEN 'NO_EXPIRY'
          WHEN expires_at < current_date THEN 'EXPIRED'
          WHEN expires_at <= current_date + 30 THEN 'EXPIRES_30_DAYS'
          WHEN expires_at <= current_date + 90 THEN 'EXPIRES_90_DAYS'
          ELSE 'CURRENT'
        END AS alert_state
      FROM compliance_credentials
      WHERE tenant_id = ${ctx.tenantId} AND archived_at IS NULL
      ORDER BY expires_at NULLS LAST
    `);
    return result.rows;
  }),

  platformReviewQueue: platformOwnerProcedure.query(async () => {
    const db = await dbOrThrow();
    const result = await db.execute(sql`
      SELECT
        t.id AS tenant_id,
        t.name AS tenant_name,
        t.plan,
        t.is_active,
        r.legal_name,
        COALESCE(r.verification_status, 'NOT_SUBMITTED') AS verification_status,
        (r.commercial_registration_hash IS NOT NULL) AS commercial_registration_on_file,
        r.updated_at AS identity_updated_at,
        COALESCE(a.status, 'MISSING') AS admission_status,
        a.isolation_revision,
        a.privacy_notice_version,
        a.dpa_version,
        a.retention_policy_version,
        a.incident_response_version,
        a.data_residency_reviewed,
        a.cross_border_processing,
        a.approved_at,
        s.status AS subscription_status,
        s.trial_end
      FROM tenants t
      LEFT JOIN tenant_registrations r ON r.tenant_id = t.id
      LEFT JOIN legal_data_admissions a ON a.tenant_id = t.id
      LEFT JOIN tenant_subscriptions s ON s.tenant_id = t.id
      WHERE r.tenant_id IS NOT NULL OR a.tenant_id IS NOT NULL
      ORDER BY
        CASE COALESCE(r.verification_status, 'NOT_SUBMITTED')
          WHEN 'PENDING' THEN 0
          WHEN 'VERIFYING' THEN 1
          WHEN 'REJECTED' THEN 2
          WHEN 'VERIFIED' THEN 3
          ELSE 4
        END,
        r.updated_at DESC NULLS LAST,
        t.name ASC
      LIMIT 250
    `);
    return result.rows;
  }),

  reviewBusinessIdentity: platformOwnerProcedure
    .input(z.object({
      tenantId: z.string().trim().min(1).max(64),
      decision: z.enum(["VERIFY", "REJECT"]),
      reason: z.string().trim().min(3).max(500).optional(),
      evidenceReference: z.string().trim().min(1).max(255).optional(),
    }).superRefine((value, ctx) => {
      if (value.decision === "REJECT" && !value.reason) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["reason"], message: "سبب الرفض مطلوب" });
      }
      if (value.decision === "VERIFY" && !value.evidenceReference) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["evidenceReference"], message: "مرجع إثبات التحقق مطلوب" });
      }
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await dbOrThrow();
      const actorId = Number(ctx.user.id);
      const reviewDetail = {
        decision: input.decision,
        reason: input.reason ?? null,
        evidenceReference: input.evidenceReference ?? null,
        reviewedBy: actorId,
        reviewedAt: new Date().toISOString(),
      };

      const outcome = await db.transaction(async (tx) => {
        const current = await tx.execute(sql`
          SELECT r.legal_name, r.verification_status
          FROM tenant_registrations r
          JOIN tenants t ON t.id = r.tenant_id
          WHERE r.tenant_id = ${input.tenantId}
          FOR UPDATE
        `);
        const row = current.rows[0] as { legal_name?: unknown; verification_status?: unknown } | undefined;
        if (!row?.legal_name) {
          throw new TRPCError({ code: "NOT_FOUND", message: "BUSINESS_IDENTITY_SUBMISSION_REQUIRED" });
        }

        const currentStatus = String(row.verification_status ?? "");
        if (input.decision === "VERIFY" && currentStatus === "VERIFIED") {
          return { legalName: String(row.legal_name), verificationStatus: "VERIFIED", idempotent: true };
        }
        if (input.decision === "REJECT" && currentStatus === "REJECTED") {
          return { legalName: String(row.legal_name), verificationStatus: "REJECTED", idempotent: true };
        }
        if (!["PENDING", "VERIFYING", "REJECTED"].includes(currentStatus)) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "BUSINESS_IDENTITY_NOT_REVIEWABLE" });
        }

        const nextStatus = input.decision === "VERIFY" ? "VERIFIED" : "REJECTED";
        await tx.execute(sql`
          UPDATE tenant_registrations
          SET verification_status = ${nextStatus},
              verified_at = CASE WHEN ${nextStatus} = 'VERIFIED' THEN now() ELSE NULL END,
              verified_by = CASE WHEN ${nextStatus} = 'VERIFIED' THEN ${String(actorId)} ELSE NULL END,
              evidence = evidence || ${JSON.stringify({ platformReview: reviewDetail })}::jsonb,
              updated_at = now()
          WHERE tenant_id = ${input.tenantId}
        `);

        await tx.execute(sql`
          UPDATE business_activation_journeys
          SET business_verified_at = CASE WHEN ${nextStatus} = 'VERIFIED' THEN now() ELSE NULL END,
              updated_at = now()
          WHERE tenant_id = ${input.tenantId}
        `);

        const progressState = input.decision === "VERIFY" ? "VALIDATED" : "NEEDS_ATTENTION";
        const progressSummary = {
          verificationStatus: nextStatus,
          platformReviewEvidenceReference: input.evidenceReference ?? null,
          reviewReason: input.reason ?? null,
        };
        await tx.execute(sql`
          UPDATE tenant_setup_progress
          SET state = ${progressState},
              summary = summary || ${JSON.stringify(progressSummary)}::jsonb,
              updated_at = now()
          WHERE tenant_id = ${input.tenantId}
            AND step_code = 'BUSINESS_IDENTITY'
        `);

        return { legalName: String(row.legal_name), verificationStatus: nextStatus, idempotent: false };
      });

      if (!outcome.idempotent) {
        await recordAuditEvent({
          userId: actorId,
          tenantId: input.tenantId,
          action: "business_identity_" + outcome.verificationStatus.toLowerCase(),
          entityType: "tenant",
          entityId: input.tenantId,
          metadata: {
            evidenceReference: input.evidenceReference ?? null,
            reasonPresent: Boolean(input.reason),
          },
          auditStatus: "success",
        });
      }
      return outcome;
    }),

  approveLegalDataAdmission: platformOwnerProcedure
    .input(z.object({
      tenantId: z.string().trim().min(1).max(64),
      isolationRevision: z.string().trim().min(2).max(64),
      privacyNoticeVersion: z.string().trim().min(2).max(64),
      dpaVersion: z.string().trim().min(2).max(64),
      retentionPolicyVersion: z.string().trim().min(2).max(64),
      incidentResponseVersion: z.string().trim().min(2).max(64),
      dataResidencyReviewed: z.literal(true),
      crossBorderProcessing: z.boolean(),
      evidenceReference: z.string().trim().min(1).max(255),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await dbOrThrow();
      const actorId = Number(ctx.user.id);
      const reviewDetail = {
        evidenceReference: input.evidenceReference ?? null,
        approvedBy: actorId,
        approvedAt: new Date().toISOString(),
      };

      await db.transaction(async (tx) => {
        const readiness = await tx.execute(sql`
          SELECT
            r.verification_status,
            s.status AS subscription_status,
            s.trial_end,
            (
              s.status = 'ACTIVE'
              OR (s.status = 'TRIAL' AND s.trial_end IS NOT NULL AND s.trial_end > now())
            ) AS entitlement_active
          FROM tenants t
          LEFT JOIN tenant_registrations r ON r.tenant_id = t.id
          LEFT JOIN tenant_subscriptions s ON s.tenant_id = t.id
          WHERE t.id = ${input.tenantId}
          LIMIT 1
        `);
        const row = readiness.rows[0] as {
          verification_status?: unknown;
          entitlement_active?: unknown;
        } | undefined;
        if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "TENANT_NOT_FOUND" });
        if (String(row.verification_status ?? "") !== "VERIFIED") {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "ORGANIZATION_VERIFICATION_REQUIRED" });
        }
        if (row.entitlement_active !== true) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "ACTIVE_ENTITLEMENT_REQUIRED" });
        }

        await tx.execute(sql`
          INSERT INTO legal_data_admissions
            (tenant_id, status, isolation_revision, privacy_notice_version, dpa_version,
             retention_policy_version, incident_response_version, data_residency_reviewed,
             cross_border_processing, approved_by, approved_at, evidence)
          VALUES
            (${input.tenantId}, 'APPROVED', ${input.isolationRevision}, ${input.privacyNoticeVersion},
             ${input.dpaVersion}, ${input.retentionPolicyVersion}, ${input.incidentResponseVersion},
             true, ${input.crossBorderProcessing}, ${String(actorId)}, now(),
             ${JSON.stringify({ platformReview: reviewDetail })}::jsonb)
          ON CONFLICT (tenant_id) DO UPDATE SET
            status = 'APPROVED',
            isolation_revision = EXCLUDED.isolation_revision,
            privacy_notice_version = EXCLUDED.privacy_notice_version,
            dpa_version = EXCLUDED.dpa_version,
            retention_policy_version = EXCLUDED.retention_policy_version,
            incident_response_version = EXCLUDED.incident_response_version,
            data_residency_reviewed = true,
            cross_border_processing = EXCLUDED.cross_border_processing,
            approved_by = EXCLUDED.approved_by,
            approved_at = now(),
            evidence = legal_data_admissions.evidence || EXCLUDED.evidence,
            updated_at = now()
        `);
      });

      await recordAuditEvent({
        userId: actorId,
        tenantId: input.tenantId,
        action: "legal_data_admission_approved",
        entityType: "tenant",
        entityId: input.tenantId,
        metadata: {
          isolationRevision: input.isolationRevision,
          privacyNoticeVersion: input.privacyNoticeVersion,
          dpaVersion: input.dpaVersion,
          retentionPolicyVersion: input.retentionPolicyVersion,
          incidentResponseVersion: input.incidentResponseVersion,
          dataResidencyReviewed: true,
          crossBorderProcessing: input.crossBorderProcessing,
          evidenceReference: input.evidenceReference ?? null,
        },
        auditStatus: "success",
      });
      return evaluateLegalDataAdmission(input.tenantId);
    }),

  lockLegalDataAdmission: platformOwnerProcedure
    .input(z.object({
      tenantId: z.string().trim().min(1).max(64),
      reason: z.string().trim().min(3).max(500),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await dbOrThrow();
      const actorId = Number(ctx.user.id);
      const detail = {
        reason: input.reason,
        lockedBy: actorId,
        lockedAt: new Date().toISOString(),
      };
      const updated = await db.execute(sql`
        UPDATE legal_data_admissions
        SET status = 'LOCKED',
            approved_by = NULL,
            approved_at = NULL,
            evidence = evidence || ${JSON.stringify({ platformLock: detail })}::jsonb,
            updated_at = now()
        WHERE tenant_id = ${input.tenantId}
        RETURNING tenant_id
      `);
      if (updated.rows.length !== 1) {
        throw new TRPCError({ code: "NOT_FOUND", message: "LEGAL_DATA_ADMISSION_NOT_FOUND" });
      }
      await recordAuditEvent({
        userId: actorId,
        tenantId: input.tenantId,
        action: "legal_data_admission_locked",
        entityType: "tenant",
        entityId: input.tenantId,
        metadata: { reasonPresent: true },
        auditStatus: "success",
      });
      return evaluateLegalDataAdmission(input.tenantId);
    }),
});
