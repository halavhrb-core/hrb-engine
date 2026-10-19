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
import {
  PrefillReviewTransitionError,
  prefillReviewDecisions,
  resolvePrefillReviewTransition,
} from "../onboarding/prefillReview";
import { PREFILL_LABEL_COLORS } from "../onboarding/prefillInventory";
import { toReviewSafePrefillReceipt } from "../onboarding/prefillReceipt.ts";

const TRIAL_DAYS = 30;
const sourceMethods = [
  "API", "READ_ONLY_DB", "CSV", "EXCEL", "SFTP", "WEBHOOK", "LOCAL_AGENT",
  "POS", "ACCOUNTING", "BACKUP", "PASSPORT", "MANUAL", "DOCUMENT", "GPS_IOT", "CAMERA_NVR",
] as const;
const prefillMethods = ["QR", "BARCODE", "COMMERCIAL_REGISTRATION", "DOCUMENT", "OFFICIAL_CONNECTOR", "MANUAL"] as const;
const itemDraftSchema = z.object({
  displayName: z.string().trim().min(2).max(160),
  labelColor: z.enum(PREFILL_LABEL_COLORS),
});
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

  /**
   * An active prefill request is idempotent per tenant, type and identifier.
   * The raw identifier is never persisted. The proposed item label is attached
   * to the existing immutable onboarding audit event, not a second item store.
   */
  requestBusinessPrefill: tenantProcedure
    .input(z.object({
      identifierType: z.enum(prefillMethods),
      identifier: z.string().trim().min(2).max(2048),
      itemDraft: itemDraftSchema.optional(),
    }).refine(input => input.identifierType === "QR" || input.identifier.length <= 256, {
      path: ["identifier"], message: "BARCODE_IDENTIFIER_TOO_LONG",
    }))
    .mutation(async ({ ctx, input }) => {
      const actor = requireTenantAdmin(ctx);
      const db = await dbOrThrow();
      const identifierHash = hash(input.identifier);
      return db.transaction(async (tx) => {
        await tx.execute(sql`
          SELECT pg_advisory_xact_lock(
            hashtext(${ctx.tenantId}),
            hashtext(${input.identifierType + ":" + identifierHash})
          )
        `);
        const previous = await tx.execute(sql`
          SELECT p.request_id, p.status, a.detail -> 'itemDraft' AS item_draft
          FROM business_prefill_requests p
          LEFT JOIN LATERAL (
            SELECT detail
            FROM business_onboarding_audit_log
            WHERE tenant_id = ${ctx.tenantId}
              AND action = 'BUSINESS_PREFILL_REQUESTED'
              AND subject_ref = p.request_id::text
            ORDER BY id ASC
            LIMIT 1
          ) a ON true
          WHERE p.tenant_id = ${ctx.tenantId}
            AND p.identifier_type = ${input.identifierType}
            AND p.identifier_hash = ${identifierHash}
            AND p.status IN ('PREFILL_PENDING_CONFIRMATION', 'SOURCE_PENDING', 'PREFILLED', 'CONFIRMED')
          ORDER BY p.created_at DESC
          LIMIT 1
        `);
        const found = previous.rows[0] as { request_id?: unknown; status?: unknown; item_draft?: unknown } | undefined;
        if (found?.request_id) {
          const parsed = itemDraftSchema.safeParse(found.item_draft);
          const storedItemDraft = parsed.success ? parsed.data : null;
          if (input.itemDraft && (!storedItemDraft ||
              storedItemDraft.displayName !== input.itemDraft.displayName ||
              storedItemDraft.labelColor !== input.itemDraft.labelColor)) {
            throw new TRPCError({ code: "CONFLICT", message: "PREFILL_ITEM_DRAFT_CONFLICT" });
          }
          return {
            requestId: String(found.request_id),
            status: String(found.status),
            itemDraft: storedItemDraft,
            serverConfirmed: true as const,
            externalLookupPerformed: false,
            reused: true,
          };
        }

        const requestId = randomUUID();
        await tx.execute(sql`
          INSERT INTO business_prefill_requests
            (request_id, tenant_id, identifier_type, identifier_hash, source_method, requested_by)
          VALUES
            (${requestId}, ${ctx.tenantId}, ${input.identifierType}, ${identifierHash}, ${input.identifierType}, ${actor.id})
        `);
        // Keep the first request and its item-draft evidence atomic. Retries add neither.
        await tx.execute(sql`
          INSERT INTO business_onboarding_audit_log
            (tenant_id, action, actor_id, correlation_id, subject_type, subject_ref, detail)
          VALUES
            (${ctx.tenantId}, 'BUSINESS_PREFILL_REQUESTED', ${actor.id}, ${randomUUID()},
             'PREFILL_REQUEST', ${requestId},
             ${JSON.stringify({
               identifierType: input.identifierType,
               sourceState: "PREFILL_PENDING_CONFIRMATION",
               itemDraft: input.itemDraft ?? null,
             })}::jsonb)
        `);
        return {
          requestId,
          status: "PREFILL_PENDING_CONFIRMATION" as const,
          itemDraft: input.itemDraft ?? null,
          serverConfirmed: true as const,
          externalLookupPerformed: false,
          reused: false,
        };
      });
    }),


  /**
   * Reads one exact review-safe receipt for the signed-in tenant. Raw identifiers
   * and hashes are neither selected nor returned. A foreign or corrupt row is null.
   */
  getPrefillReceipt: tenantProcedure
    .input(z.object({ requestId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      requireTenantAdmin(ctx);
      const db = await dbOrThrow();
      const result = await db.execute(sql`
        SELECT p.request_id, p.identifier_type, p.status, p.result_reference, p.created_at, p.confirmed_at,
               a.detail -> 'itemDraft' AS item_draft
        FROM business_prefill_requests p
        JOIN LATERAL (
          SELECT detail
          FROM business_onboarding_audit_log
          WHERE tenant_id = ${ctx.tenantId}
            AND action = 'BUSINESS_PREFILL_REQUESTED'
            AND subject_ref = p.request_id::text
          ORDER BY id ASC
          LIMIT 1
        ) a ON true
        WHERE p.tenant_id = ${ctx.tenantId}
          AND p.request_id = ${input.requestId}::uuid
        LIMIT 1
      `);
      return toReviewSafePrefillReceipt(result.rows[0] ?? null);
    }),

  /** Lists the bounded owner queue; exact local-receipt reconciliation uses getPrefillReceipt. */
  listPrefillReviewQueue: tenantProcedure.query(async ({ ctx }) => {
    requireTenantAdmin(ctx);
    const db = await dbOrThrow();
    const result = await db.execute(sql`
      SELECT p.request_id, p.identifier_type, p.status, p.result_reference, p.created_at, p.confirmed_at,
             a.detail -> 'itemDraft' AS item_draft
      FROM business_prefill_requests p
      JOIN LATERAL (
        SELECT detail
        FROM business_onboarding_audit_log
        WHERE tenant_id = ${ctx.tenantId}
          AND action = 'BUSINESS_PREFILL_REQUESTED'
          AND subject_ref = p.request_id::text
        ORDER BY id ASC
        LIMIT 1
      ) a ON true
      WHERE p.tenant_id = ${ctx.tenantId}
        AND jsonb_typeof(a.detail -> 'itemDraft') = 'object'
      ORDER BY
        CASE p.status WHEN 'PREFILL_PENDING_CONFIRMATION' THEN 0 WHEN 'PREFILLED' THEN 1 ELSE 2 END,
        p.created_at DESC
      LIMIT 100
    `);
    return result.rows.flatMap(row => {
      const receipt = toReviewSafePrefillReceipt(row);
      return receipt ? [receipt] : [];
    });
  }),

  /**
   * Records one tenant-owner decision for an existing item draft. The row lock makes
   * concurrent equal decisions reusable and conflicting terminal decisions fail.
   * This does not create an inventory item, stock movement, or accounting entry.
   */
  reviewPrefillItemDraft: tenantProcedure
    .input(z.object({
      requestId: z.string().uuid(),
      decision: z.enum(prefillReviewDecisions),
      reason: z.string().trim().min(3).max(500).optional(),
    }).superRefine((value, ctx) => {
      if (value.decision === "REJECT" && !value.reason) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["reason"], message: "PREFILL_REJECTION_REASON_REQUIRED" });
      }
    }))
    .mutation(async ({ ctx, input }) => {
      const actor = requireTenantAdmin(ctx);
      const db = await dbOrThrow();
      return db.transaction(async tx => {
        const locked = await tx.execute(sql`
          SELECT request_id, status, confirmed_at
          FROM business_prefill_requests
          WHERE tenant_id = ${ctx.tenantId} AND request_id = ${input.requestId}::uuid
          FOR UPDATE
        `);
        const request = locked.rows[0] as {
          request_id?: unknown; status?: unknown; confirmed_at?: unknown;
        } | undefined;
        if (!request?.request_id) {
          throw new TRPCError({ code: "NOT_FOUND", message: "PREFILL_REQUEST_NOT_FOUND" });
        }

        const evidence = await tx.execute(sql`
          SELECT detail -> 'itemDraft' AS item_draft
          FROM business_onboarding_audit_log
          WHERE tenant_id = ${ctx.tenantId}
            AND action = 'BUSINESS_PREFILL_REQUESTED'
            AND subject_ref = ${input.requestId}
          ORDER BY id ASC
          LIMIT 1
        `);
        const rawDraft = (evidence.rows[0] as { item_draft?: unknown } | undefined)?.item_draft;
        const parsedDraft = itemDraftSchema.safeParse(rawDraft);
        const itemDraft = parsedDraft.success ? parsedDraft.data : null;
        let transition;
        try {
          transition = resolvePrefillReviewTransition(String(request.status), input.decision, Boolean(itemDraft));
        } catch (error) {
          if (error instanceof PrefillReviewTransitionError) {
            throw new TRPCError({
              code: error.code === "PREFILL_REVIEW_CONFLICT" ? "CONFLICT" : "PRECONDITION_FAILED",
              message: error.code,
            });
          }
          throw error;
        }

        if (transition.reused) {
          return {
            requestId: input.requestId,
            status: transition.nextStatus,
            itemDraft,
            reviewedAt: request.confirmed_at ?? null,
            reused: true,
            inventoryItemCreated: false,
          };
        }

        const updated = await tx.execute(sql`
          UPDATE business_prefill_requests
          SET status = ${transition.nextStatus},
              confirmed_by = CASE WHEN ${transition.nextStatus} = 'CONFIRMED' THEN ${actor.id} ELSE NULL END,
              confirmed_at = CASE WHEN ${transition.nextStatus} = 'CONFIRMED' THEN now() ELSE NULL END,
              updated_at = now()
          WHERE tenant_id = ${ctx.tenantId} AND request_id = ${input.requestId}::uuid
          RETURNING confirmed_at
        `);
        await tx.execute(sql`
          INSERT INTO business_onboarding_audit_log
            (tenant_id, action, actor_id, correlation_id, subject_type, subject_ref, detail)
          VALUES
            (${ctx.tenantId},
             ${input.decision === "APPROVE" ? "PREFILL_ITEM_DRAFT_APPROVED" : "PREFILL_ITEM_DRAFT_REJECTED"},
             ${actor.id}, ${randomUUID()}, 'PREFILL_REQUEST', ${input.requestId},
             ${JSON.stringify({
               decision: input.decision,
               reason: input.reason ?? null,
               itemDraft,
               inventoryItemCreated: false,
             })}::jsonb)
        `);
        return {
          requestId: input.requestId,
          status: transition.nextStatus,
          itemDraft,
          reviewedAt: (updated.rows[0] as { confirmed_at?: unknown } | undefined)?.confirmed_at ?? null,
          reused: false,
          inventoryItemCreated: false,
        };
      });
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
