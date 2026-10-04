import { createHash, randomBytes, randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { RBAC_MODULES } from "../auth/rbac";
import {
  admittedEnterpriseProcedure,
  router,
  tenantProcedure,
} from "../_core/trpc";
import { evaluateLegalDataAdmission } from "../_core/legalDataAdmission";
import { getDb } from "../db";

const TRIAL_DAYS = 30;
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
    const admission = await evaluateLegalDataAdmission(ctx.tenantId);
    return {
      levels: ["QUICK_LOGIN", "EXPLORATION", "REAL_BUSINESS_ACTIVATION"] as const,
      channels: [
        { provider: "GOOGLE", state: "EXTERNAL_GATE" },
        { provider: "MICROSOFT", state: "EXTERNAL_GATE" },
        { provider: "APPLE", state: "EXTERNAL_GATE" },
        { provider: "EMAIL", state: "AVAILABLE_FOR_EXISTING_VERIFIED_ACCOUNT" },
        { provider: "MOBILE", state: "EXTERNAL_GATE" },
      ],
      trial: { durationDays: TRIAL_DAYS, separateTrialDatabase: false, tenantMode: "LIVE" },
      legalAdmission: admission,
    };
  }),

  journey: tenantProcedure.query(async ({ ctx }) => {
    const db = await dbOrThrow();
    const journey = await db.execute(sql`
      SELECT entry_level, activation_status, trial_started_at, trial_ends_at, business_verified_at
      FROM business_activation_journeys WHERE tenant_id = ${ctx.tenantId} LIMIT 1
    `);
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
      journey: journey.rows[0] ?? null,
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

  /** Starts the same tenant's 30-day entitlement. No organisation facts are collected here. */
  startTrialActivation: tenantProcedure.mutation(async ({ ctx }) => {
    const actor = requireTenantAdmin(ctx);
    const db = await dbOrThrow();
    await db.transaction(async (tx) => {
      await tx.execute(sql`
        INSERT INTO business_activation_journeys
          (tenant_id, entry_level, activation_status, trial_started_at, trial_ends_at, created_by, updated_by)
        VALUES
          (${ctx.tenantId}, 'REAL_BUSINESS_ACTIVATION', 'TRIAL_ACTIVE', now(), now() + interval '30 days', ${actor.id}, ${actor.id})
        ON CONFLICT (tenant_id) DO UPDATE SET
          entry_level = 'REAL_BUSINESS_ACTIVATION', activation_status = 'TRIAL_ACTIVE',
          trial_started_at = COALESCE(business_activation_journeys.trial_started_at, now()),
          trial_ends_at = GREATEST(COALESCE(business_activation_journeys.trial_ends_at, now()), now() + interval '30 days'),
          updated_by = ${actor.id}, updated_at = now()
      `);
      await tx.execute(sql`
        INSERT INTO tenant_subscriptions
          (tenant_id, plan_code, status, trial_start, trial_end, activated_at, auto_renew)
        VALUES
          (${ctx.tenantId}, 'FULL_PLATFORM_TRIAL', 'TRIAL', now(), now() + interval '30 days', now(), false)
        ON CONFLICT (tenant_id) DO UPDATE SET
          plan_code = 'FULL_PLATFORM_TRIAL', status = 'TRIAL',
          trial_start = COALESCE(tenant_subscriptions.trial_start, now()),
          trial_end = GREATEST(COALESCE(tenant_subscriptions.trial_end, now()), now() + interval '30 days'),
          activated_at = COALESCE(tenant_subscriptions.activated_at, now()), updated_at = now()
      `);
    });
    await audit(ctx.tenantId, actor.id, "TRIAL_ACTIVATION_STARTED", "TENANT", ctx.tenantId, { durationDays: TRIAL_DAYS });
    return { status: "TRIAL_ACTIVE" as const, durationDays: TRIAL_DAYS, realDataAllowed: false };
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
          RETURNING legal_name, verification_status,
                    (commercial_registration_hash IS NOT NULL) AS commercial_registration_on_file
        `);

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
    const result = await db.execute(sql`
      SELECT template_id, role_key, display_name, permissions, scope_rules, is_system_template, is_enabled, disabled_at
      FROM business_role_templates
      WHERE tenant_id = ${ctx.tenantId}
      ORDER BY is_system_template DESC, display_name ASC
    `);
    return result.rows;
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
});
