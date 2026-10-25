import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { tenants } from "../../drizzle/schema";
import { normalizeEnabledModules } from "../../shared/enterprise-modules";
import { recordAuditEvent } from "../auth/auditRecorder";
import { sectorGuidanceRouter } from "./sectorGuidance";
import { admittedEnterpriseProcedure, router, tenantProcedure } from "../_core/trpc";
import { getDb } from "../db";
import {
  composeTemplate,
  dynamicCapabilityRegistry,
  SECTOR_TEMPLATE_IDS,
  SECTOR_TEMPLATE_REGISTRY,
  SETUP_STEP_CODES,
  type SetupStepState,
} from "../sectorTemplates/registry";

const sourceMethods = [
  "API", "READ_ONLY_DB", "CSV", "EXCEL", "SFTP", "WEBHOOK", "LOCAL_AGENT",
  "POS", "ACCOUNTING", "BACKUP", "PASSPORT", "MANUAL", "DOCUMENT", "GPS_IOT", "CAMERA_NVR",
] as const;

const compositionSchema = z.object({
  templateId: z.enum(SECTOR_TEMPLATE_IDS),
  businessSize: z.enum(["MICRO", "SMALL", "MEDIUM", "ENTERPRISE"]),
  branchModel: z.enum(["SINGLE", "MULTI_BRANCH"]),
  warehouseModel: z.enum(["NONE", "SINGLE", "CENTRAL_AND_BRANCH"]),
  posEnabled: z.boolean(),
  accountingEnabled: z.boolean(),
  deliveryEnabled: z.boolean(),
  fleetEnabled: z.boolean(),
  hrEnabled: z.boolean(),
  complianceEnabled: z.boolean(),
});

function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
    } catch {
      return {};
    }
  }
  return {};
}

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string");
  if (typeof value === "string") {
    try {
      return asStringArray(JSON.parse(value));
    } catch {
      return [];
    }
  }
  return [];
}


const UNIFIED_ALWAYS_ON_SERVICES = ["monitoring", "ai_services"] as const;
const AUTO_OPERATIONAL_ADDONS = new Set([
  "retail",
  "logistics",
  "manufacturing",
  "maintenance",
] as const);

function textField(payload: Record<string, unknown>, key: string): string {
  const value = payload[key];
  return typeof value === "string" ? value.trim() : "";
}

function normalizeBusinessSignal(payload: Record<string, unknown>): string {
  return [
    textField(payload, "legalNameAr"),
    textField(payload, "legalNameEn"),
    textField(payload, "businessDescription"),
    textField(payload, "productsOrServices"),
  ].filter(Boolean).join(" ").toLocaleLowerCase("ar");
}

function inferInternalTemplate(signal: string): (typeof SECTOR_TEMPLATE_IDS)[number] {
  const rules: Array<[(typeof SECTOR_TEMPLATE_IDS)[number], RegExp]> = [
    ["SPARE_PARTS", /(قطع\s*غيار|spare\s*parts?|auto\s*parts?)/i],
    ["RESTAURANT_BUFFET", /(مطعم|بوفيه|مقهى|كافيه|restaurant|cafe|food)/i],
    ["WORKSHOP", /(ورشة|كراج|صيانة\s*مركبات|workshop|garage|repair)/i],
    ["LOGISTICS", /(لوجست|نقل|شحن|توصيل|أسطول|transport|shipping|delivery|fleet)/i],
    ["FACTORY", /(مصنع|تصنيع|معمل|خط\s*إنتاج|factory|manufactur|production)/i],
    ["FARM_AGRICULTURE", /(مزرعة|زراع|محصول|farm|agri|crop)/i],
    ["SERVICES_OFFICE", /(مكتب\s*خدمات|معاملات|office\s*services?)/i],
    ["MULTI_BRANCH_COMPANY", /(متعدد\s*الفروع|عدة\s*فروع|سلسلة\s*فروع|multi[-\s]*branch)/i],
    ["SUPERMARKET_GROCERY", /(سوبر|بقال|تموين|متجر|محل|عطور|بخور|retail|shop|store|market|perfume|incense)/i],
  ];
  return rules.find(([, pattern]) => pattern.test(signal))?.[0] ?? "GENERAL_TRADING";
}

function inferAutomaticComposition(payload: Record<string, unknown>) {
  const signal = normalizeBusinessSignal(payload);
  const templateId = inferInternalTemplate(signal);
  const multiBranch = /(فروع|branches|multi[-\s]*branch)/i.test(signal);
  const hasWarehouse = /(مستودع|مخزن|warehouse|storage)/i.test(signal);
  const delivery = /(توصيل|delivery|شحن|shipping)/i.test(signal);
  const fleet = /(أسطول|مركبات|fleet|transport)/i.test(signal);
  const pos = ["SUPERMARKET_GROCERY", "RESTAURANT_BUFFET", "SPARE_PARTS", "GENERAL_TRADING"].includes(templateId)
    || /(نقطة\s*بيع|كاشير|pos|متجر|محل|shop|store)/i.test(signal);

  return {
    templateId,
    businessSize: "SMALL" as const,
    branchModel: multiBranch ? "MULTI_BRANCH" as const : "SINGLE" as const,
    warehouseModel: hasWarehouse
      ? (multiBranch ? "CENTRAL_AND_BRANCH" as const : "SINGLE" as const)
      : "NONE" as const,
    posEnabled: pos,
    accountingEnabled: true,
    deliveryEnabled: delivery,
    fleetEnabled: fleet,
    hrEnabled: true,
    complianceEnabled: true,
  };
}

function requireTenantAdmin(ctx: { user: { id: number; role?: string } | null | undefined }) {
  if (!ctx.user || ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "BUSINESS_ADMIN_REQUIRED" });
  return ctx.user;
}

async function dbOrThrow() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
  return db;
}

async function audit(tenantId: string, actorId: number, action: string, subjectRef: string | null, detail: Record<string, unknown>) {
  const db = await dbOrThrow();
  await db.execute(sql`
    INSERT INTO business_onboarding_audit_log
      (tenant_id, action, actor_id, correlation_id, subject_type, subject_ref, detail)
    VALUES
      (${tenantId}, ${action}, ${actorId}, ${randomUUID()}, 'SECTOR_TEMPLATE', ${subjectRef}, ${JSON.stringify(detail)}::jsonb)
  `);
}

function stepProjection(rows: Array<Record<string, unknown>>) {
  const byStep = new Map(rows.map((row) => [String(row.step_code), row]));
  return SETUP_STEP_CODES.map((step, index) => {
    const row = byStep.get(step);
    return {
      stepCode: step,
      order: index + 1,
      state: String(row?.state ?? "NOT_STARTED") as SetupStepState,
      summary: row?.summary ?? {},
      evidenceRef: row?.evidence_ref ?? null,
      updatedAt: row?.updated_at ?? null,
    };
  });
}

export const sectorTemplateSetupRouter = router({
  guidance: sectorGuidanceRouter,
  /** Available without business data admission so a user can explore templates honestly. */
  catalog: tenantProcedure.query(() => ({
    templates: SECTOR_TEMPLATE_REGISTRY,
    capabilities: dynamicCapabilityRegistry(),
    sourceMethods,
    setupSteps: SETUP_STEP_CODES,
  })),

  preview: tenantProcedure.input(compositionSchema).query(({ input }) => composeTemplate(input)),

  current: tenantProcedure.query(async ({ ctx }) => {
    const db = await dbOrThrow();
    const [configResult, progressResult, mirrorsResult, mirrorDetailsResult] = await Promise.all([
      db.execute(sql`
        SELECT template_id, composition, proposed_modules, applied_modules, role_template_keys, state, applied_at, updated_at
        FROM tenant_sector_template_configs WHERE tenant_id = ${ctx.tenantId} AND archived_at IS NULL LIMIT 1
      `),
      db.execute(sql`
        SELECT step_code, state, summary, evidence_ref, updated_at
        FROM tenant_setup_progress WHERE tenant_id = ${ctx.tenantId}
      `),
      db.execute(sql`
        SELECT connection_state, count(*)::int AS count
        FROM source_mirror_connections
        WHERE tenant_id = ${ctx.tenantId} AND disabled_at IS NULL
        GROUP BY connection_state
      `),
      db.execute(sql`
        SELECT source_method, branch_refs
        FROM source_mirror_connections
        WHERE tenant_id = ${ctx.tenantId} AND disabled_at IS NULL
      `),
    ]);
    const sourceMethods = (mirrorDetailsResult.rows as Array<{ source_method?: unknown }>).map((row) => String(row.source_method)).filter(Boolean);
    const moduleSuggestions = new Set<string>();
    if (sourceMethods.includes("POS")) moduleSuggestions.add("retail");
    if (sourceMethods.includes("ACCOUNTING")) moduleSuggestions.add("accounting");
    if (sourceMethods.includes("GPS_IOT")) moduleSuggestions.add("logistics");
    if (sourceMethods.includes("CAMERA_NVR")) moduleSuggestions.add("monitoring");
    if (sourceMethods.some((method) => ["CSV", "EXCEL", "READ_ONLY_DB", "BACKUP"].includes(method))) moduleSuggestions.add("inventory");
    return {
      config: configResult.rows[0] ?? null,
      steps: stepProjection(progressResult.rows as Array<Record<string, unknown>>),
      sourceMirrorStates: mirrorsResult.rows,
      autoDiscovery: {
        sourceMethods: Array.from(new Set(sourceMethods)),
        moduleSuggestions: Array.from(moduleSuggestions),
        appliedAutomatically: false,
      },
    };
  }),

  /**
   * Customer-facing onboarding never asks for a sector/template.
   * HRB derives an internal capability profile from the submitted business profile,
   * applies the unified core, and enables only evidence-based add-ons.
   */
  autoConfigureFromProfile: tenantProcedure.mutation(async ({ ctx }) => {
    const actor = requireTenantAdmin(ctx);
    const db = await dbOrThrow();

    const existing = await db.execute(sql`
      SELECT template_id, applied_modules, state
      FROM tenant_sector_template_configs
      WHERE tenant_id = ${ctx.tenantId} AND archived_at IS NULL
      LIMIT 1
    `);
    const existingRow = existing.rows[0] as { template_id?: unknown; applied_modules?: unknown; state?: unknown } | undefined;
    if (String(existingRow?.state ?? "") === "APPLIED") {
      const enabledModules = normalizeEnabledModules(asStringArray(existingRow?.applied_modules));
      return {
        success: true as const,
        alreadyConfigured: true as const,
        enabledModules,
        configuredServicesCount: enabledModules.length,
      };
    }

    const profileResult = await db.execute(sql`
      SELECT payload
      FROM owner_onboarding_drafts
      WHERE tenant_id = ${ctx.tenantId}
        AND actor_id = ${actor.id}
        AND section_key = 'business_profile'
        AND submitted_at IS NOT NULL
      ORDER BY submitted_at DESC
      LIMIT 1
    `);
    const profileRow = profileResult.rows[0] as { payload?: unknown } | undefined;
    const profile = asRecord(profileRow?.payload);
    if (!textField(profile, "legalNameAr") && !textField(profile, "legalNameEn")) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "BUSINESS_PROFILE_REQUIRED",
      });
    }

    const composition = inferAutomaticComposition(profile);
    const businessName = textField(profile, "legalNameAr") || textField(profile, "legalNameEn");
    const proposal = composeTemplate(composition);
    const operationalAddons = proposal.modules.filter(moduleCode =>
      AUTO_OPERATIONAL_ADDONS.has(moduleCode as "retail" | "logistics" | "manufacturing" | "maintenance"),
    );
    const enabledModules = normalizeEnabledModules([
      ...operationalAddons,
      ...UNIFIED_ALWAYS_ON_SERVICES,
    ]);

    const tenantRows = await db.select().from(tenants).where(eq(tenants.id, ctx.tenantId)).limit(1);
    const tenant = tenantRows[0];
    if (!tenant) throw new TRPCError({ code: "NOT_FOUND", message: "TENANT_NOT_FOUND" });

    const settings = asRecord(tenant.settings);
    const enterprise = asRecord(settings.enterprise);
    const nextSettings = {
      ...settings,
      enterprise: {
        ...enterprise,
        enabledModules,
        sectorTemplateId: composition.templateId,
        roleTemplateKeys: proposal.roleTemplateKeys,
        autoConfigured: true,
        updatedAt: new Date().toISOString(),
        updatedBy: actor.id,
      },
    };

    await db.transaction(async (tx) => {
      await tx.update(tenants).set({ settings: nextSettings, name: businessName }).where(eq(tenants.id, ctx.tenantId));
      await tx.execute(sql`
        INSERT INTO tenant_sector_template_configs
          (tenant_id, template_id, composition, proposed_modules, applied_modules, role_template_keys, state, created_by, updated_by, applied_by, applied_at)
        VALUES
          (${ctx.tenantId}, ${composition.templateId}, ${JSON.stringify({ ...composition, source: "AUTO_BUSINESS_PROFILE" })}::jsonb,
           ${JSON.stringify(enabledModules)}::jsonb, ${JSON.stringify(enabledModules)}::jsonb,
           ${JSON.stringify(proposal.roleTemplateKeys)}::jsonb, 'APPLIED', ${actor.id}, ${actor.id}, ${actor.id}, now())
        ON CONFLICT (tenant_id) DO UPDATE SET
          template_id = EXCLUDED.template_id,
          composition = EXCLUDED.composition,
          proposed_modules = EXCLUDED.proposed_modules,
          applied_modules = EXCLUDED.applied_modules,
          role_template_keys = EXCLUDED.role_template_keys,
          state = 'APPLIED',
          applied_by = EXCLUDED.applied_by,
          applied_at = now(),
          updated_by = EXCLUDED.updated_by,
          updated_at = now()
      `);
      for (const step of SETUP_STEP_CODES) {
        await tx.execute(sql`
          INSERT INTO tenant_setup_progress (tenant_id, step_code, state, updated_by)
          VALUES (${ctx.tenantId}, ${step}, 'NOT_STARTED', ${actor.id})
          ON CONFLICT (tenant_id, step_code) DO NOTHING
        `);
      }
    });

    await recordAuditEvent({
      userId: actor.id,
      tenantId: ctx.tenantId,
      action: "tenant_unified_services_auto_configured",
      entityType: "tenant",
      entityId: ctx.tenantId,
      metadata: {
        enabledModules,
        internalProfileStored: true,
        customerSelectedSector: false,
      },
      auditStatus: "success",
    });
    await audit(ctx.tenantId, actor.id, "UNIFIED_SERVICES_AUTO_CONFIGURED", null, {
      enabledModules,
      source: "AUTO_BUSINESS_PROFILE",
    });

    return {
      success: true as const,
      alreadyConfigured: false as const,
      enabledModules,
      configuredServicesCount: enabledModules.length,
    };
  }),

  /** A draft uses no business facts and can be resumed before the Legal Data Admission Gate opens. */
  saveDraft: tenantProcedure.input(compositionSchema).mutation(async ({ ctx, input }) => {
    const actor = requireTenantAdmin(ctx);
    const db = await dbOrThrow();
    const proposal = composeTemplate(input);

    const existing = await db.execute(sql`
      SELECT template_id, proposed_modules
      FROM tenant_sector_template_configs
      WHERE tenant_id = ${ctx.tenantId} AND archived_at IS NULL
      LIMIT 1
    `);
    const existingRow = existing.rows[0] as { template_id?: unknown; proposed_modules?: unknown } | undefined;
    if (existingRow) {
      const currentTemplateId = String(existingRow.template_id ?? "");
      if (currentTemplateId && currentTemplateId !== input.templateId) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "TEMPLATE_CHANGE_REQUIRES_PLATFORM_OWNER",
        });
      }
      const currentModules = new Set(asStringArray(existingRow.proposed_modules));
      const expansion = proposal.modules.filter(moduleCode => !currentModules.has(moduleCode));
      if (expansion.length > 0) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "SERVICE_EXPANSION_REQUIRES_PLATFORM_OWNER",
        });
      }
    }

    await db.transaction(async (tx) => {
      await tx.execute(sql`
        INSERT INTO tenant_sector_template_configs
          (tenant_id, template_id, composition, proposed_modules, applied_modules, role_template_keys, state, created_by, updated_by)
        VALUES
          (${ctx.tenantId}, ${input.templateId}, ${JSON.stringify(input)}::jsonb, ${JSON.stringify(proposal.modules)}::jsonb, '[]'::jsonb, ${JSON.stringify(proposal.roleTemplateKeys)}::jsonb, 'PROPOSED', ${actor.id}, ${actor.id})
        ON CONFLICT (tenant_id) DO UPDATE SET
          template_id = ${input.templateId}, composition = ${JSON.stringify(input)}::jsonb,
          proposed_modules = ${JSON.stringify(proposal.modules)}::jsonb,
          role_template_keys = ${JSON.stringify(proposal.roleTemplateKeys)}::jsonb,
          state = 'PROPOSED', updated_by = ${actor.id}, updated_at = now()
      `);
      for (const step of SETUP_STEP_CODES) {
        await tx.execute(sql`
          INSERT INTO tenant_setup_progress (tenant_id, step_code, state, updated_by)
          VALUES (${ctx.tenantId}, ${step}, 'NOT_STARTED', ${actor.id})
          ON CONFLICT (tenant_id, step_code) DO NOTHING
        `);
      }
    });
    await audit(ctx.tenantId, actor.id, "SECTOR_TEMPLATE_DRAFT_SAVED", input.templateId, { modules: proposal.modules });
    return { template: proposal.template, proposedModules: proposal.modules, steps: proposal.steps, state: "PROPOSED" as const };
  }),

  /** Applies module defaults only after legal admission; operating data remains untouched. */
  applyDraft: admittedEnterpriseProcedure("settings", "settings").mutation(async ({ ctx }) => {
    const actor = requireTenantAdmin(ctx);
    const db = await dbOrThrow();
    const config = await db.execute(sql`
      SELECT template_id, proposed_modules, role_template_keys
      FROM tenant_sector_template_configs
      WHERE tenant_id = ${ctx.tenantId} AND archived_at IS NULL
      LIMIT 1
    `);
    const row = config.rows[0] as { template_id?: unknown; proposed_modules?: unknown; role_template_keys?: unknown } | undefined;
    if (!row?.template_id) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "SECTOR_TEMPLATE_DRAFT_REQUIRED" });
    const tenant = await db.select().from(tenants).where(eq(tenants.id, ctx.tenantId)).limit(1);
    if (!tenant[0]) throw new TRPCError({ code: "NOT_FOUND", message: "TENANT_NOT_FOUND" });
    const settings = asRecord(tenant[0].settings);
    const enterprise = asRecord(settings.enterprise);
    const proposedModules = asStringArray(row.proposed_modules);
    // The registered activity/package is authoritative for the tenant shell.
    // Never union historical/global modules back into the customer's workspace:
    // that would re-expose sectors the customer did not request.
    const enabledModules = normalizeEnabledModules(proposedModules);
    const nextSettings = {
      ...settings,
      enterprise: {
        ...enterprise,
        enabledModules,
        sectorTemplateId: String(row.template_id),
        roleTemplateKeys: asStringArray(row.role_template_keys),
        updatedAt: new Date().toISOString(),
        updatedBy: actor.id,
      },
    };
    await db.transaction(async (tx) => {
      await tx.update(tenants).set({ settings: nextSettings }).where(eq(tenants.id, ctx.tenantId));
      await tx.execute(sql`
        UPDATE tenant_sector_template_configs
        SET applied_modules = ${JSON.stringify(enabledModules)}::jsonb, state = 'APPLIED', applied_at = now(), applied_by = ${actor.id}, updated_by = ${actor.id}, updated_at = now()
        WHERE tenant_id = ${ctx.tenantId} AND archived_at IS NULL
      `);
    });
    await recordAuditEvent({
      userId: actor.id, tenantId: ctx.tenantId, action: "tenant_sector_template_applied", entityType: "tenant", entityId: ctx.tenantId,
      metadata: { templateId: String(row.template_id), enabledModules }, auditStatus: "success",
    });
    await audit(ctx.tenantId, actor.id, "SECTOR_TEMPLATE_APPLIED", String(row.template_id), { enabledModules });
    return { success: true as const, templateId: String(row.template_id), enabledModules };
  }),

  /** Read-only reconciliation/exceptions view from existing intake evidence, never fabricated browser counts. */
  exceptionSummary: admittedEnterpriseProcedure("integrations", "integrations").query(async ({ ctx }) => {
    const db = await dbOrThrow();
    const result = await db.execute(sql`
      SELECT
        COALESCE(SUM(b.staged_record_count), 0)::int AS found,
        COALESCE(SUM(b.written_record_count), 0)::int AS matched,
        COALESCE(SUM(b.quarantined_record_count), 0)::int AS needs_review,
        COALESCE(SUM(CASE WHEN r.status = 'FAIL' THEN 1 ELSE 0 END), 0)::int AS reconciliation_failures,
        COALESCE(SUM(CASE WHEN r.status = 'PENDING' THEN 1 ELSE 0 END), 0)::int AS reconciliation_pending
      FROM intake_batches b
      LEFT JOIN intake_reconciliation_runs r ON r.tenant_id = b.tenant_id AND r.batch_id = b.batch_id
      WHERE b.tenant_id = ${ctx.tenantId}
    `);
    const row = result.rows[0] as Record<string, unknown> | undefined;
    const found = Number(row?.found ?? 0);
    const matched = Number(row?.matched ?? 0);
    const needsReview = Number(row?.needs_review ?? 0);
    const reconciliationFailures = Number(row?.reconciliation_failures ?? 0);
    const reconciliationPending = Number(row?.reconciliation_pending ?? 0);
    return {
      found, matched, duplicate: 0, missing: 0, unmapped: 0, needsReview,
      reconciliationFailures, reconciliationPending,
      reviewRequired: needsReview > 0 || reconciliationFailures > 0 || reconciliationPending > 0,
    };
  }),
});
