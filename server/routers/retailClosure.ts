import { createHash, randomBytes, randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { admittedTenantProcedure, publicProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { recordAuditEvent } from "../auth/auditRecorder";

const sourceClasses = [
  "PHYSICAL", "INVENTORY", "POS", "ACCOUNTING", "RECEIPT", "TRANSFER",
  "CAMERA_EVENT", "SIGNED_EXPORT", "AGENT",
] as const;
const connectorKeys = [
  "SHAMEL", "GENERIC_POS", "GENERIC_ERP", "ONVIF_NVR", "IOT_SENSOR",
  "SIGNED_EXPORT", "CUSTOM_READONLY",
] as const;
const siteTypes = ["STORE", "WAREHOUSE", "VEHICLE"] as const;
const zoneTypes = [
  "RECEIVING", "COLD_ROOM", "FREEZER", "BEVERAGES", "AISLE", "BAY", "SHELF",
  "WAREHOUSE_BIN", "CASHIER", "BACKROOM", "VEHICLE_CARGO", "OTHER",
] as const;
const teamKeys = [
  "RECEIVING", "COLD_CHAIN", "BEVERAGES", "SHELF_GROCERY", "WAREHOUSE", "CASHIER_POS",
  "ACCOUNTING_RECONCILIATION", "VEHICLE_DELIVERY", "EVIDENCE_REVIEW",
] as const;
const taskStatuses = ["PENDING", "IN_PROGRESS", "REVIEW_REQUIRED", "VERIFIED", "BLOCKED"] as const;
const discrepancyCodes = [
  "COUNT_MISMATCH", "ACCOUNTING_NEGATIVE_ZERO", "NEGATIVE_STOCK", "POS_WITHOUT_STOCK_MOVEMENT",
  "STOCK_WITHOUT_POS", "RECEIPT_NOT_POSTED", "TRANSFER_GAP", "CAMERA_EVIDENCE_CONFLICT",
  "SOURCE_STALE", "MISSING_EVIDENCE", "DUPLICATE_OBSERVATION",
] as const;

type SourceClass = (typeof sourceClasses)[number];
type TeamKey = (typeof teamKeys)[number];
type SiteRow = {
  site_id: string;
  site_type: (typeof siteTypes)[number];
  branch_id: number | null;
  warehouse_id: number | null;
  vehicle_id: number | null;
};
type ObservationRow = {
  observation_id: string;
  site_id: string;
  zone_id: string | null;
  source_class: SourceClass;
  truth_status: "OBSERVED" | "DERIVED" | "REVIEW_REQUIRED";
  sku_ref: string;
  quantity: string | number | null;
  source_display_value: string | null;
  source_observed_at: Date | string | null;
  evidence_hash: string | null;
};

function sha(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
function uniqueStrings<T extends string>(items: readonly T[]): T[] {
  return Array.from(new Set(items));
}
function asStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}
function isNegativeZeroDisplay(value: string | null | undefined): boolean {
  return typeof value === "string" && /^-0(?:\.0+)?$/.test(value.trim());
}
function asFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
function ownerContext(ctx: { user: { id: number; role?: string; tenantRole?: string | null } | null | undefined }) {
  const tenantRole = ctx.user?.tenantRole?.trim().toLowerCase();
  if (!ctx.user || ctx.user.role !== "admin" || !["owner", "business_owner"].includes(tenantRole || "")) {
    throw new TRPCError({ code: "FORBIDDEN", message: "OWNER_OPERATION_REQUIRED" });
  }
  return ctx.user;
}
function isOwner(ctx: { user: { role?: string; tenantRole?: string | null } | null | undefined }): boolean {
  const role = ctx.user?.tenantRole?.trim().toLowerCase();
  return ctx.user?.role === "admin" && ["owner", "business_owner"].includes(role || "");
}
async function dbOrThrow() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
  return db;
}
async function audit(
  ctx: { tenantId: string; user: { id: number } },
  action: string,
  entityType: string,
  entityId: string,
  metadata: Record<string, unknown>,
) {
  await recordAuditEvent({
    userId: ctx.user.id,
    tenantId: ctx.tenantId,
    action,
    entityType,
    entityId,
    metadata,
    auditStatus: "success",
  });
}
async function closureRow(tenantId: string, closureId: string) {
  const db = await dbOrThrow();
  const result = await db.execute(sql`
    SELECT closure_id,status,required_source_classes,required_connector_keys,source_cutoff_at,business_label
    FROM retail_closure_sessions
    WHERE tenant_id=${tenantId} AND closure_id=${closureId}::uuid
    LIMIT 1
  `);
  const row = result.rows[0] as {
    closure_id?: string;
    status?: string;
    required_source_classes?: unknown;
    required_connector_keys?: unknown;
    source_cutoff_at?: Date | string | null;
    business_label?: string;
  } | undefined;
  if (!row?.closure_id) throw new TRPCError({ code: "NOT_FOUND", message: "RETAIL_CLOSURE_NOT_FOUND" });
  return row;
}
async function siteRow(tenantId: string, closureId: string, siteId: string): Promise<SiteRow> {
  const db = await dbOrThrow();
  const result = await db.execute(sql`
    SELECT site_id,site_type,branch_id,warehouse_id,vehicle_id
    FROM retail_closure_sites
    WHERE tenant_id=${tenantId} AND closure_id=${closureId}::uuid AND site_id=${siteId}::uuid
    LIMIT 1
  `);
  const row = result.rows[0] as SiteRow | undefined;
  if (!row?.site_id) throw new TRPCError({ code: "NOT_FOUND", message: "RETAIL_CLOSURE_SITE_NOT_FOUND" });
  return row;
}

const allowedActionsBySource: Record<SourceClass, readonly string[]> = {
  PHYSICAL: ["REVIEW_STOCK", "BRANCH_OPERATIONS_READ"],
  INVENTORY: ["REVIEW_STOCK", "REVIEW_DATA_EXCEPTION"],
  POS: ["DECLARE_SHIFT_CLOSE", "REVIEW_DATA_EXCEPTION"],
  ACCOUNTING: ["MATCH_INVOICE", "REVIEW_DATA_EXCEPTION"],
  RECEIPT: ["RECEIVE_PURCHASE", "REVIEW_STOCK"],
  TRANSFER: ["REVIEW_STOCK", "BRANCH_OPERATIONS_READ"],
  CAMERA_EVENT: ["REVIEW_DATA_EXCEPTION"],
  SIGNED_EXPORT: ["REVIEW_DATA_EXCEPTION"],
  AGENT: ["REVIEW_DATA_EXCEPTION"],
};

async function requireSiteWriteAccess(
  ctx: { tenantId: string; user: { openId: string; id: number; role?: string; tenantRole?: string | null } },
  closureId: string,
  siteId: string,
  sourceClass: SourceClass,
) {
  if (isOwner(ctx)) return;
  const db = await dbOrThrow();
  const site = await siteRow(ctx.tenantId, closureId, siteId);
  const scopes = await db.execute(sql`
    SELECT branch_id,warehouse_id,permitted_actions
    FROM retail_user_access_scopes
    WHERE tenant_id=${ctx.tenantId} AND user_open_id=${ctx.user.openId}
      AND status='ACTIVE' AND active_from <= now() AND (expires_at IS NULL OR expires_at > now())
  `);
  const allowed = allowedActionsBySource[sourceClass];
  const scopeAllowed = (scopes.rows as Array<{ branch_id?: unknown; warehouse_id?: unknown; permitted_actions?: unknown }>).some((scope) => {
    const branch = scope.branch_id == null ? null : Number(scope.branch_id);
    const warehouse = scope.warehouse_id == null ? null : Number(scope.warehouse_id);
    if (branch !== null && site.branch_id !== branch) return false;
    if (warehouse !== null && site.warehouse_id !== warehouse) return false;
    return asStringArray(scope.permitted_actions).some((action) => allowed.includes(action));
  });
  if (scopeAllowed) return;
  const assigned = await db.execute(sql`
    SELECT 1 FROM retail_closure_tasks
    WHERE tenant_id=${ctx.tenantId} AND closure_id=${closureId}::uuid AND site_id=${siteId}::uuid
      AND assigned_user_open_id=${ctx.user.openId} AND status IN ('PENDING','IN_PROGRESS','REVIEW_REQUIRED')
    LIMIT 1
  `);
  if (!assigned.rows[0]) throw new TRPCError({ code: "FORBIDDEN", message: "RETAIL_CLOSURE_SOURCE_SCOPE_FORBIDDEN" });
}

async function requireReviewAccess(ctx: { tenantId: string; user: { openId: string; role?: string; tenantRole?: string | null } }) {
  if (isOwner(ctx)) return;
  const db = await dbOrThrow();
  const result = await db.execute(sql`
    SELECT permitted_actions FROM retail_user_access_scopes
    WHERE tenant_id=${ctx.tenantId} AND user_open_id=${ctx.user.openId}
      AND status='ACTIVE' AND active_from <= now() AND (expires_at IS NULL OR expires_at > now())
  `);
  if (!(result.rows as Array<{ permitted_actions?: unknown }>).some((row) => asStringArray(row.permitted_actions).includes("REVIEW_DATA_EXCEPTION"))) {
    throw new TRPCError({ code: "FORBIDDEN", message: "RETAIL_CLOSURE_REVIEW_SCOPE_REQUIRED" });
  }
}

async function upsertDiscrepancy(args: {
  tenantId: string;
  closureId: string;
  siteId: string;
  zoneId: string | null;
  skuRef: string;
  code: (typeof discrepancyCodes)[number];
  severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  detail: Record<string, unknown>;
}) {
  const db = await dbOrThrow();
  const key = sha([args.closureId, args.siteId, args.zoneId ?? "SITE", args.skuRef, args.code].join("|"));
  const discrepancyId = randomUUID();
  await db.execute(sql`
    INSERT INTO retail_closure_discrepancies
      (discrepancy_id,tenant_id,closure_id,site_id,zone_id,discrepancy_key,sku_ref,code,severity,status,detail)
    VALUES
      (${discrepancyId},${args.tenantId},${args.closureId}::uuid,${args.siteId}::uuid,${args.zoneId}::uuid,
       ${key},${args.skuRef},${args.code},${args.severity},'OPEN',${JSON.stringify(args.detail)}::jsonb)
    ON CONFLICT (tenant_id,closure_id,discrepancy_key) DO UPDATE SET
      severity=EXCLUDED.severity,
      detail=EXCLUDED.detail,
      status=CASE WHEN retail_closure_discrepancies.status IN ('RESOLVED','DISMISSED_WITH_EVIDENCE')
                  THEN retail_closure_discrepancies.status ELSE 'OPEN' END
  `);
}

async function readiness(tenantId: string, closureId: string) {
  const db = await dbOrThrow();
  const session = await closureRow(tenantId, closureId);
  const [sites, tasks, discrepancies, sources, connectors] = await Promise.all([
    db.execute(sql`
      SELECT count(*)::int total,
             count(*) FILTER (WHERE canonical_link_status='VERIFIED')::int canonical_verified,
             count(*) FILTER (WHERE status='VERIFIED')::int site_verified
      FROM retail_closure_sites WHERE tenant_id=${tenantId} AND closure_id=${closureId}::uuid
    `),
    db.execute(sql`
      SELECT count(*)::int total,
             count(*) FILTER (WHERE status='VERIFIED')::int verified,
             count(*) FILTER (WHERE status IN ('BLOCKED','REVIEW_REQUIRED'))::int blocked_or_review
      FROM retail_closure_tasks WHERE tenant_id=${tenantId} AND closure_id=${closureId}::uuid
    `),
    db.execute(sql`
      SELECT count(*) FILTER (WHERE status IN ('OPEN','REVIEW_REQUIRED'))::int open_total,
             count(*) FILTER (WHERE status IN ('OPEN','REVIEW_REQUIRED') AND severity IN ('HIGH','CRITICAL'))::int high_critical
      FROM retail_closure_discrepancies WHERE tenant_id=${tenantId} AND closure_id=${closureId}::uuid
    `),
    db.execute(sql`
      SELECT DISTINCT source_class FROM retail_closure_observations
      WHERE tenant_id=${tenantId} AND closure_id=${closureId}::uuid AND truth_status='OBSERVED'
    `),
    db.execute(sql`
      SELECT DISTINCT ON (r.provider_key)
             r.provider_key,r.health_status,r.observed_at,c.state contract_state
      FROM retail_closure_connector_receipts r
      JOIN retail_connector_contracts c
        ON c.tenant_id=r.tenant_id AND c.contract_id=r.contract_id
      WHERE r.tenant_id=${tenantId} AND r.closure_id=${closureId}::uuid
      ORDER BY r.provider_key,r.observed_at DESC
    `),
  ]);
  const siteCounts = (sites.rows[0] ?? {}) as Record<string, unknown>;
  const taskCounts = (tasks.rows[0] ?? {}) as Record<string, unknown>;
  const discrepancyCounts = (discrepancies.rows[0] ?? {}) as Record<string, unknown>;
  const sourceSet = new Set((sources.rows as Array<{ source_class?: unknown }>).map((row) => String(row.source_class)));
  const requiredSources = asStringArray(session.required_source_classes);
  const requiredConnectors = asStringArray(session.required_connector_keys);
  const connectorMap = new Map((connectors.rows as Array<{ provider_key?: unknown; health_status?: unknown; contract_state?: unknown }>).map((row) => [String(row.provider_key), row]));
  const siteTotal = Number(siteCounts.total ?? 0);
  const taskTotal = Number(taskCounts.total ?? 0);
  const sourceReadiness = requiredSources.map((source) => ({ source, observed: sourceSet.has(source) }));
  const connectorReadiness = requiredConnectors.map((providerKey) => {
    const latest = connectorMap.get(providerKey);
    return {
      providerKey,
      contractState: latest?.contract_state ? String(latest.contract_state) : "NOT_CONFIGURED",
      healthStatus: latest?.health_status ? String(latest.health_status) : "UNPROVEN",
      ready: latest?.contract_state === "APPROVED_READ_ONLY" && latest?.health_status === "READ_OK",
    };
  });
  const gates = {
    sourceCutoff: Boolean(session.source_cutoff_at),
    sites: siteTotal > 0 && Number(siteCounts.canonical_verified ?? 0) === siteTotal && Number(siteCounts.site_verified ?? 0) === siteTotal,
    tasks: taskTotal > 0 && Number(taskCounts.verified ?? 0) === taskTotal && Number(taskCounts.blocked_or_review ?? 0) === 0,
    sources: sourceReadiness.every((item) => item.observed),
    connectors: connectorReadiness.every((item) => item.ready),
    discrepancies: Number(discrepancyCounts.open_total ?? 0) === 0,
  };
  return {
    session: { closureId: session.closure_id, status: session.status, businessLabel: session.business_label, sourceCutoffAt: session.source_cutoff_at ?? null },
    gates,
    canClose: Object.values(gates).every(Boolean),
    counts: {
      sites: siteTotal,
      sitesCanonicalVerified: Number(siteCounts.canonical_verified ?? 0),
      sitesVerified: Number(siteCounts.site_verified ?? 0),
      tasks: taskTotal,
      tasksVerified: Number(taskCounts.verified ?? 0),
      openDiscrepancies: Number(discrepancyCounts.open_total ?? 0),
      highCriticalDiscrepancies: Number(discrepancyCounts.high_critical ?? 0),
    },
    sourceReadiness,
    connectorReadiness,
  };
}

export const retailClosureRouter = router({
  resolveBootstrap: publicProcedure
    .input(z.object({ token: z.string().trim().min(32).max(256) }))
    .query(async ({ input }) => {
      const db = await dbOrThrow();
      const result = await db.execute(sql`
        SELECT business_label,status,bootstrap_expires_at,bootstrap_consumed_at
        FROM retail_closure_sessions
        WHERE bootstrap_token_hash=${sha(input.token)}
        LIMIT 1
      `);
      const row = result.rows[0] as { business_label?: string; status?: string; bootstrap_expires_at?: Date | string; bootstrap_consumed_at?: Date | string | null } | undefined;
      if (!row?.business_label) throw new TRPCError({ code: "NOT_FOUND", message: "RETAIL_BOOTSTRAP_NOT_FOUND" });
      const expired = !row.bootstrap_expires_at || new Date(row.bootstrap_expires_at).getTime() <= Date.now();
      return {
        businessLabel: row.business_label,
        state: expired ? "EXPIRED" as const : row.bootstrap_consumed_at ? "CLAIMED" as const : "READY" as const,
        requiresAuthentication: true as const,
        tenantIdExposed: false as const,
      };
    }),

  createSession: admittedTenantProcedure
    .input(z.object({
      businessLabel: z.string().trim().min(2).max(160),
      requiredSources: z.array(z.enum(sourceClasses)).min(1).max(sourceClasses.length).default(["PHYSICAL", "INVENTORY"]),
      requiredConnectors: z.array(z.enum(connectorKeys)).max(connectorKeys.length).default([]),
      bootstrapExpiresInHours: z.number().int().min(1).max(168).default(24),
    }))
    .mutation(async ({ ctx, input }) => {
      const owner = ownerContext(ctx); const db = await dbOrThrow();
      const closureId = randomUUID();
      const token = randomBytes(32).toString("base64url");
      const expiresAt = new Date(Date.now() + input.bootstrapExpiresInHours * 3_600_000).toISOString();
      await db.execute(sql`
        INSERT INTO retail_closure_sessions
          (closure_id,tenant_id,business_label,bootstrap_token_hash,required_source_classes,required_connector_keys,bootstrap_expires_at,created_by)
        VALUES
          (${closureId},${ctx.tenantId},${input.businessLabel},${sha(token)},${JSON.stringify(uniqueStrings(input.requiredSources))}::jsonb,
           ${JSON.stringify(uniqueStrings(input.requiredConnectors))}::jsonb,${expiresAt}::timestamptz,${owner.id})
      `);
      await audit(ctx, "retail_closure_created", "retail_closure", closureId, {
        requiredSources: uniqueStrings(input.requiredSources), requiredConnectors: uniqueStrings(input.requiredConnectors), bootstrapExpiresInHours: input.bootstrapExpiresInHours,
      });
      return {
        closureId,
        bootstrapToken: token,
        activationPath: `/activation?retailClosure=${encodeURIComponent(token)}`,
        expiresAt,
        rawTokenPersisted: false as const,
      };
    }),

  claimBootstrap: admittedTenantProcedure
    .input(z.object({ token: z.string().trim().min(32).max(256) }))
    .mutation(async ({ ctx, input }) => {
      ownerContext(ctx); const db = await dbOrThrow();
      const result = await db.execute(sql`
        UPDATE retail_closure_sessions
        SET bootstrap_consumed_at=now(),status='READY_FOR_SOURCE_DISCOVERY',updated_at=now()
        WHERE tenant_id=${ctx.tenantId} AND bootstrap_token_hash=${sha(input.token)}
          AND bootstrap_consumed_at IS NULL AND bootstrap_expires_at > now()
        RETURNING closure_id,business_label
      `);
      const row = result.rows[0] as { closure_id?: string; business_label?: string } | undefined;
      if (!row?.closure_id) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "RETAIL_BOOTSTRAP_INVALID_EXPIRED_OR_WRONG_TENANT" });
      await audit(ctx, "retail_closure_bootstrap_claimed", "retail_closure", row.closure_id, { businessLabel: row.business_label });
      return { closureId: row.closure_id, businessLabel: row.business_label, state: "READY_FOR_SOURCE_DISCOVERY" as const };
    }),

  addSite: admittedTenantProcedure
    .input(z.object({
      closureId: z.string().uuid(), siteRef: z.string().trim().min(1).max(96), siteType: z.enum(siteTypes), displayName: z.string().trim().min(2).max(160),
      branchId: z.number().int().positive().optional(), warehouseId: z.number().int().positive().optional(), vehicleId: z.number().int().positive().optional(),
      sourceReference: z.string().trim().min(1).max(512).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      ownerContext(ctx); const db = await dbOrThrow(); await closureRow(ctx.tenantId, input.closureId);
      const refs = [input.branchId, input.warehouseId, input.vehicleId].filter((value) => value !== undefined);
      if (refs.length > 1) throw new TRPCError({ code: "BAD_REQUEST", message: "ONLY_ONE_CANONICAL_SITE_REFERENCE_ALLOWED" });
      if (input.branchId && input.siteType !== "STORE") throw new TRPCError({ code: "BAD_REQUEST", message: "BRANCH_REFERENCE_REQUIRES_STORE" });
      if (input.warehouseId && input.siteType !== "WAREHOUSE") throw new TRPCError({ code: "BAD_REQUEST", message: "WAREHOUSE_REFERENCE_REQUIRES_WAREHOUSE" });
      if (input.vehicleId && input.siteType !== "VEHICLE") throw new TRPCError({ code: "BAD_REQUEST", message: "VEHICLE_REFERENCE_REQUIRES_VEHICLE" });
      if (input.branchId) {
        const found = await db.execute(sql`SELECT 1 FROM branches WHERE tenant_id=${ctx.tenantId} AND id=${input.branchId} LIMIT 1`);
        if (!found.rows[0]) throw new TRPCError({ code: "NOT_FOUND", message: "TENANT_BRANCH_NOT_FOUND" });
      }
      if (input.warehouseId) {
        const found = await db.execute(sql`SELECT 1 FROM warehouses WHERE tenant_id=${ctx.tenantId} AND id=${input.warehouseId} LIMIT 1`);
        if (!found.rows[0]) throw new TRPCError({ code: "NOT_FOUND", message: "TENANT_WAREHOUSE_NOT_FOUND" });
      }
      if (input.vehicleId) {
        const found = await db.execute(sql`SELECT 1 FROM vehicles WHERE tenant_id=${ctx.tenantId} AND id=${input.vehicleId} LIMIT 1`);
        if (!found.rows[0]) throw new TRPCError({ code: "NOT_FOUND", message: "TENANT_VEHICLE_NOT_FOUND" });
      }
      const siteId = randomUUID();
      const canonicalVerified = refs.length === 1;
      await db.execute(sql`
        INSERT INTO retail_closure_sites
          (site_id,tenant_id,closure_id,site_ref,site_type,display_name,branch_id,warehouse_id,vehicle_id,canonical_link_status,source_reference_hash)
        VALUES
          (${siteId},${ctx.tenantId},${input.closureId}::uuid,${input.siteRef},${input.siteType},${input.displayName},${input.branchId ?? null},
           ${input.warehouseId ?? null},${input.vehicleId ?? null},${canonicalVerified ? "VERIFIED" : "PLANNED"},${input.sourceReference ? sha(input.sourceReference) : null})
      `);
      await audit(ctx, "retail_closure_site_added", "retail_closure_site", siteId, { closureId: input.closureId, siteType: input.siteType, canonicalVerified });
      return { siteId, canonicalLinkStatus: canonicalVerified ? "VERIFIED" as const : "PLANNED" as const };
    }),

  addZone: admittedTenantProcedure
    .input(z.object({
      closureId: z.string().uuid(), siteId: z.string().uuid(), zoneRef: z.string().trim().min(1).max(128), zoneType: z.enum(zoneTypes), defaultTeamKey: z.enum(teamKeys),
      aisleRef: z.string().trim().max(64).optional(), bayRef: z.string().trim().max(64).optional(), shelfRef: z.string().trim().max(64).optional(), positionRef: z.string().trim().max(64).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      ownerContext(ctx); const db = await dbOrThrow(); await siteRow(ctx.tenantId, input.closureId, input.siteId);
      const zoneId = randomUUID();
      await db.execute(sql`
        INSERT INTO retail_closure_zones
          (zone_id,tenant_id,closure_id,site_id,zone_ref,zone_type,default_team_key,aisle_ref,bay_ref,shelf_ref,position_ref)
        VALUES
          (${zoneId},${ctx.tenantId},${input.closureId}::uuid,${input.siteId}::uuid,${input.zoneRef},${input.zoneType},${input.defaultTeamKey},
           ${input.aisleRef ?? null},${input.bayRef ?? null},${input.shelfRef ?? null},${input.positionRef ?? null})
      `);
      await audit(ctx, "retail_closure_zone_added", "retail_closure_zone", zoneId, { closureId: input.closureId, siteId: input.siteId, zoneType: input.zoneType, teamKey: input.defaultTeamKey });
      return { zoneId, status: "PLANNED" as const };
    }),

  seedTasks: admittedTenantProcedure
    .input(z.object({ closureId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      ownerContext(ctx); const db = await dbOrThrow(); await closureRow(ctx.tenantId, input.closureId);
      const zones = await db.execute(sql`
        SELECT z.zone_id,z.site_id,z.zone_type,z.default_team_key,s.site_type
        FROM retail_closure_zones z JOIN retail_closure_sites s
          ON s.tenant_id=z.tenant_id AND s.closure_id=z.closure_id AND s.site_id=z.site_id
        WHERE z.tenant_id=${ctx.tenantId} AND z.closure_id=${input.closureId}::uuid
        ORDER BY s.site_ref,z.zone_ref
      `);
      let createdOrPreserved = 0;
      for (const raw of zones.rows as Array<{ zone_id: string; site_id: string; zone_type: string; default_team_key: TeamKey }>) {
        const taskType = raw.zone_type === "RECEIVING" ? "CONFIRM_RECEIPT"
          : raw.zone_type === "CASHIER" ? "VERIFY_SOURCE"
          : raw.zone_type === "VEHICLE_CARGO" ? "CONFIRM_TRANSFER" : "COUNT";
        const key = sha([input.closureId, raw.site_id, raw.zone_id, raw.default_team_key, taskType].join("|"));
        await db.execute(sql`
          INSERT INTO retail_closure_tasks
            (task_id,tenant_id,closure_id,site_id,zone_id,task_key,team_key,task_type,evidence_required)
          VALUES
            (${randomUUID()},${ctx.tenantId},${input.closureId}::uuid,${raw.site_id}::uuid,${raw.zone_id}::uuid,${key},${raw.default_team_key},${taskType},true)
          ON CONFLICT (tenant_id,closure_id,task_key) DO NOTHING
        `);
        createdOrPreserved += 1;
      }
      const stores = await db.execute(sql`
        SELECT site_id FROM retail_closure_sites
        WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid AND site_type='STORE'
      `);
      for (const raw of stores.rows as Array<{ site_id: string }>) {
        for (const [team, taskType] of [["ACCOUNTING_RECONCILIATION", "RECONCILE"], ["CASHIER_POS", "VERIFY_SOURCE"]] as const) {
          const key = sha([input.closureId, raw.site_id, "SITE", team, taskType].join("|"));
          await db.execute(sql`
            INSERT INTO retail_closure_tasks
              (task_id,tenant_id,closure_id,site_id,zone_id,task_key,team_key,task_type,evidence_required)
            VALUES
              (${randomUUID()},${ctx.tenantId},${input.closureId}::uuid,${raw.site_id}::uuid,NULL,${key},${team},${taskType},true)
            ON CONFLICT (tenant_id,closure_id,task_key) DO NOTHING
          `);
          createdOrPreserved += 1;
        }
      }
      await db.execute(sql`UPDATE retail_closure_sessions SET status='IN_PROGRESS',updated_at=now() WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid AND status IN ('DRAFT','READY_FOR_SOURCE_DISCOVERY')`);
      await audit(ctx, "retail_closure_tasks_seeded", "retail_closure", input.closureId, { generatedCandidates: createdOrPreserved });
      return { generatedCandidates: createdOrPreserved, idempotent: true as const };
    }),

  assignTask: admittedTenantProcedure
    .input(z.object({ closureId: z.string().uuid(), taskId: z.string().uuid(), userOpenId: z.string().trim().min(3).max(256) }))
    .mutation(async ({ ctx, input }) => {
      ownerContext(ctx); const db = await dbOrThrow();
      const member = await db.execute(sql`SELECT 1 FROM tenant_memberships WHERE tenant_id=${ctx.tenantId} AND user_open_id=${input.userOpenId} AND status='active' LIMIT 1`);
      if (!member.rows[0]) throw new TRPCError({ code: "NOT_FOUND", message: "ACTIVE_TENANT_MEMBER_NOT_FOUND" });
      const changed = await db.execute(sql`
        UPDATE retail_closure_tasks SET assigned_user_open_id=${input.userOpenId},updated_at=now()
        WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid AND task_id=${input.taskId}::uuid AND status <> 'VERIFIED'
        RETURNING task_id
      `);
      if (!changed.rows[0]) throw new TRPCError({ code: "NOT_FOUND", message: "RETAIL_CLOSURE_TASK_NOT_ASSIGNABLE" });
      await audit(ctx, "retail_closure_task_assigned", "retail_closure_task", input.taskId, { closureId: input.closureId, userOpenId: input.userOpenId });
      return { taskId: input.taskId, assigned: true as const };
    }),

  myTaskQueue: admittedTenantProcedure
    .input(z.object({ closureId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const db = await dbOrThrow();
      if (isOwner(ctx)) {
        return (await db.execute(sql`
          SELECT t.task_id,t.site_id,t.zone_id,t.team_key,t.task_type,t.assigned_user_open_id,t.evidence_required,t.status,
                 s.site_ref,s.display_name,z.zone_ref,z.zone_type,z.aisle_ref,z.bay_ref,z.shelf_ref,z.position_ref
          FROM retail_closure_tasks t
          JOIN retail_closure_sites s ON s.tenant_id=t.tenant_id AND s.closure_id=t.closure_id AND s.site_id=t.site_id
          LEFT JOIN retail_closure_zones z ON z.tenant_id=t.tenant_id AND z.closure_id=t.closure_id AND z.site_id=t.site_id AND z.zone_id=t.zone_id
          WHERE t.tenant_id=${ctx.tenantId} AND t.closure_id=${input.closureId}::uuid
          ORDER BY t.status,t.team_key,s.site_ref,z.zone_ref NULLS FIRST
        `)).rows;
      }
      return (await db.execute(sql`
        SELECT DISTINCT t.task_id,t.site_id,t.zone_id,t.team_key,t.task_type,t.assigned_user_open_id,t.evidence_required,t.status,
               s.site_ref,s.display_name,z.zone_ref,z.zone_type,z.aisle_ref,z.bay_ref,z.shelf_ref,z.position_ref
        FROM retail_closure_tasks t
        JOIN retail_closure_sites s ON s.tenant_id=t.tenant_id AND s.closure_id=t.closure_id AND s.site_id=t.site_id
        LEFT JOIN retail_closure_zones z ON z.tenant_id=t.tenant_id AND z.closure_id=t.closure_id AND z.site_id=t.site_id AND z.zone_id=t.zone_id
        LEFT JOIN retail_user_access_scopes a ON a.tenant_id=t.tenant_id AND a.user_open_id=${ctx.user.openId}
          AND a.status='ACTIVE' AND a.active_from <= now() AND (a.expires_at IS NULL OR a.expires_at > now())
        WHERE t.tenant_id=${ctx.tenantId} AND t.closure_id=${input.closureId}::uuid
          AND (t.assigned_user_open_id=${ctx.user.openId}
               OR ((a.branch_id IS NULL OR a.branch_id=s.branch_id) AND (a.warehouse_id IS NULL OR a.warehouse_id=s.warehouse_id)))
        ORDER BY t.status,t.team_key,s.site_ref,z.zone_ref NULLS FIRST
      `)).rows;
    }),

  recordObservation: admittedTenantProcedure
    .input(z.object({
      closureId: z.string().uuid(), siteId: z.string().uuid(), zoneId: z.string().uuid().optional(), sourceClass: z.enum(sourceClasses),
      truthStatus: z.enum(["OBSERVED", "DERIVED", "REVIEW_REQUIRED"]), skuRef: z.string().trim().min(1).max(160), quantity: z.number().finite().optional(),
      sourceDisplayValue: z.string().trim().max(96).optional(), sourceReference: z.string().trim().min(1).max(512), sourceObservedAt: z.string().datetime(),
      evidenceHash: z.string().regex(/^[a-f0-9]{64}$/i).optional(), note: z.string().trim().max(1000).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      await requireSiteWriteAccess(ctx, input.closureId, input.siteId, input.sourceClass);
      const db = await dbOrThrow(); await closureRow(ctx.tenantId, input.closureId); await siteRow(ctx.tenantId, input.closureId, input.siteId);
      if (input.zoneId) {
        const zone = await db.execute(sql`SELECT 1 FROM retail_closure_zones WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid AND site_id=${input.siteId}::uuid AND zone_id=${input.zoneId}::uuid LIMIT 1`);
        if (!zone.rows[0]) throw new TRPCError({ code: "NOT_FOUND", message: "RETAIL_CLOSURE_ZONE_NOT_FOUND" });
      }
      const observedAt = new Date(input.sourceObservedAt);
      if (observedAt.getTime() > Date.now() + 300_000) throw new TRPCError({ code: "BAD_REQUEST", message: "SOURCE_OBSERVED_AT_IN_FUTURE" });
      if (["PHYSICAL", "CAMERA_EVENT", "AGENT"].includes(input.sourceClass) && !input.evidenceHash) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "EVIDENCE_HASH_REQUIRED_FOR_OBSERVED_PHYSICAL_OR_MACHINE_SOURCE" });
      }
      if (input.truthStatus === "OBSERVED" && input.quantity === undefined && !input.sourceDisplayValue) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "OBSERVED_VALUE_REQUIRED" });
      }
      const sourceReferenceHash = sha(input.sourceReference);
      const evidenceHash = input.evidenceHash?.toLowerCase() ?? null;
      const observationKey = sha([input.closureId, input.siteId, input.zoneId ?? "SITE", input.sourceClass, input.skuRef, sourceReferenceHash, evidenceHash ?? "NO_EVIDENCE"].join("|"));
      const observationId = randomUUID();
      const inserted = await db.execute(sql`
        INSERT INTO retail_closure_observations
          (observation_id,tenant_id,closure_id,site_id,zone_id,observation_key,source_class,truth_status,sku_ref,quantity,source_display_value,source_reference_hash,source_observed_at,evidence_hash,note,created_by)
        VALUES
          (${observationId},${ctx.tenantId},${input.closureId}::uuid,${input.siteId}::uuid,${input.zoneId ?? null}::uuid,${observationKey},${input.sourceClass},${input.truthStatus},
           ${input.skuRef},${input.quantity ?? null},${input.sourceDisplayValue ?? null},${sourceReferenceHash},${input.sourceObservedAt}::timestamptz,${evidenceHash},${input.note ?? null},${ctx.user.id})
        ON CONFLICT (tenant_id,closure_id,observation_key) DO NOTHING
        RETURNING observation_id
      `);
      const actualId = (inserted.rows[0] as { observation_id?: string } | undefined)?.observation_id;
      await audit(ctx, actualId ? "retail_closure_observation_recorded" : "retail_closure_observation_deduplicated", "retail_closure", input.closureId, {
        siteId: input.siteId, zoneId: input.zoneId ?? null, sourceClass: input.sourceClass, truthStatus: input.truthStatus, skuRef: input.skuRef,
      });
      return { observationId: actualId ?? null, duplicateSuppressed: !actualId, sourceReferencePersisted: false as const };
    }),

  reconcile: admittedTenantProcedure
    .input(z.object({ closureId: z.string().uuid(), freshnessWindowMinutes: z.number().int().min(1).max(43_200).optional() }))
    .mutation(async ({ ctx, input }) => {
      await requireReviewAccess(ctx); const db = await dbOrThrow(); const session = await closureRow(ctx.tenantId, input.closureId);
      const result = await db.execute(sql`
        SELECT observation_id,site_id,zone_id,source_class,truth_status,sku_ref,quantity,source_display_value,source_observed_at,evidence_hash
        FROM retail_closure_observations
        WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid
        ORDER BY source_observed_at DESC NULLS LAST,created_at DESC
      `);
      const groups = new Map<string, Map<SourceClass, ObservationRow>>();
      let generated = 0;
      for (const observation of result.rows as ObservationRow[]) {
        const groupKey = [observation.site_id, observation.zone_id ?? "SITE", observation.sku_ref].join("|");
        let latest = groups.get(groupKey); if (!latest) { latest = new Map(); groups.set(groupKey, latest); }
        if (!latest.has(observation.source_class)) latest.set(observation.source_class, observation);
      }
      for (const latest of groups.values()) {
        const exemplar = Array.from(latest.values())[0]; if (!exemplar) continue;
        const accounting = latest.get("ACCOUNTING");
        if (accounting && isNegativeZeroDisplay(accounting.source_display_value)) {
          await upsertDiscrepancy({ tenantId: ctx.tenantId, closureId: input.closureId, siteId: exemplar.site_id, zoneId: exemplar.zone_id, skuRef: exemplar.sku_ref,
            code: "ACCOUNTING_NEGATIVE_ZERO", severity: "HIGH", detail: { sourceDisplayValue: accounting.source_display_value, observationId: accounting.observation_id } }); generated += 1;
        }
        for (const source of ["INVENTORY", "ACCOUNTING"] as const) {
          const item = latest.get(source); const quantity = asFiniteNumber(item?.quantity);
          if (item && quantity !== null && quantity < 0) {
            await upsertDiscrepancy({ tenantId: ctx.tenantId, closureId: input.closureId, siteId: exemplar.site_id, zoneId: exemplar.zone_id, skuRef: exemplar.sku_ref,
              code: "NEGATIVE_STOCK", severity: "HIGH", detail: { sourceClass: source, quantity, observationId: item.observation_id } }); generated += 1;
          }
        }
        const physical = latest.get("PHYSICAL"); const inventory = latest.get("INVENTORY");
        const physicalQty = asFiniteNumber(physical?.quantity); const inventoryQty = asFiniteNumber(inventory?.quantity);
        if (physical && inventory && physical.truth_status === "OBSERVED" && inventory.truth_status === "OBSERVED" && physicalQty !== null && inventoryQty !== null && Math.abs(physicalQty - inventoryQty) > 0.000001) {
          await upsertDiscrepancy({ tenantId: ctx.tenantId, closureId: input.closureId, siteId: exemplar.site_id, zoneId: exemplar.zone_id, skuRef: exemplar.sku_ref,
            code: "COUNT_MISMATCH", severity: "HIGH", detail: { physicalQuantity: physicalQty, inventoryQuantity: inventoryQty, physicalObservationId: physical.observation_id, inventoryObservationId: inventory.observation_id } }); generated += 1;
        }
        if (input.freshnessWindowMinutes && session.source_cutoff_at) {
          const cutoff = new Date(session.source_cutoff_at).getTime(); const threshold = input.freshnessWindowMinutes * 60_000;
          for (const item of latest.values()) {
            if (item.source_observed_at && cutoff - new Date(item.source_observed_at).getTime() > threshold) {
              await upsertDiscrepancy({ tenantId: ctx.tenantId, closureId: input.closureId, siteId: exemplar.site_id, zoneId: exemplar.zone_id, skuRef: exemplar.sku_ref,
                code: "SOURCE_STALE", severity: "MEDIUM", detail: { sourceClass: item.source_class, observationId: item.observation_id, freshnessWindowMinutes: input.freshnessWindowMinutes } }); generated += 1;
            }
          }
        }
      }
      await db.execute(sql`UPDATE retail_closure_sessions SET status=CASE WHEN EXISTS (SELECT 1 FROM retail_closure_discrepancies d WHERE d.tenant_id=${ctx.tenantId} AND d.closure_id=${input.closureId}::uuid AND d.status IN ('OPEN','REVIEW_REQUIRED')) THEN 'REVIEW_REQUIRED' ELSE status END,updated_at=now() WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid`);
      await audit(ctx, "retail_closure_reconciled", "retail_closure", input.closureId, { discrepancySignals: generated, freshnessWindowMinutes: input.freshnessWindowMinutes ?? null });
      return { discrepancySignals: generated, truthAuthority: "EVIDENCE_ONLY" as const, autoResolved: 0 as const };
    }),

  requestHiddenStockEvidence: admittedTenantProcedure
    .input(z.object({ closureId: z.string().uuid(), discrepancyId: z.string().uuid(), assignedUserOpenId: z.string().trim().min(3).max(256).optional() }))
    .mutation(async ({ ctx, input }) => {
      await requireReviewAccess(ctx); const db = await dbOrThrow();
      const result = await db.execute(sql`
        SELECT d.site_id,d.zone_id,d.sku_ref,z.default_team_key
        FROM retail_closure_discrepancies d
        LEFT JOIN retail_closure_zones z ON z.tenant_id=d.tenant_id AND z.closure_id=d.closure_id AND z.site_id=d.site_id AND z.zone_id=d.zone_id
        WHERE d.tenant_id=${ctx.tenantId} AND d.closure_id=${input.closureId}::uuid AND d.discrepancy_id=${input.discrepancyId}::uuid
          AND d.status IN ('OPEN','REVIEW_REQUIRED') LIMIT 1
      `);
      const row = result.rows[0] as { site_id?: string; zone_id?: string | null; sku_ref?: string; default_team_key?: TeamKey } | undefined;
      if (!row?.site_id || !row.zone_id || !row.sku_ref) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "TARGETED_ZONE_EVIDENCE_NOT_APPLICABLE" });
      const key = sha([input.closureId, row.site_id, row.zone_id, row.sku_ref, "VERIFY_HIDDEN_STOCK", input.discrepancyId].join("|"));
      const taskId = randomUUID();
      const inserted = await db.execute(sql`
        INSERT INTO retail_closure_tasks
          (task_id,tenant_id,closure_id,site_id,zone_id,task_key,team_key,task_type,assigned_user_open_id,evidence_required,status)
        VALUES
          (${taskId},${ctx.tenantId},${input.closureId}::uuid,${row.site_id}::uuid,${row.zone_id}::uuid,${key},${row.default_team_key ?? "EVIDENCE_REVIEW"},'VERIFY_HIDDEN_STOCK',${input.assignedUserOpenId ?? null},true,'PENDING')
        ON CONFLICT (tenant_id,closure_id,task_key) DO NOTHING RETURNING task_id
      `);
      const actual = (inserted.rows[0] as { task_id?: string } | undefined)?.task_id;
      await audit(ctx, "retail_closure_targeted_evidence_requested", "retail_closure", input.closureId, { discrepancyId: input.discrepancyId, skuRef: row.sku_ref, duplicateSuppressed: !actual });
      return { taskId: actual ?? null, duplicateSuppressed: !actual, requestFullRescan: false as const };
    }),

  setTaskStatus: admittedTenantProcedure
    .input(z.object({ closureId: z.string().uuid(), taskId: z.string().uuid(), status: z.enum(taskStatuses) }))
    .mutation(async ({ ctx, input }) => {
      const db = await dbOrThrow();
      const result = await db.execute(sql`
        SELECT t.site_id,t.zone_id,t.team_key,t.evidence_required,t.assigned_user_open_id,s.branch_id,s.warehouse_id
        FROM retail_closure_tasks t JOIN retail_closure_sites s
          ON s.tenant_id=t.tenant_id AND s.closure_id=t.closure_id AND s.site_id=t.site_id
        WHERE t.tenant_id=${ctx.tenantId} AND t.closure_id=${input.closureId}::uuid AND t.task_id=${input.taskId}::uuid LIMIT 1
      `);
      const task = result.rows[0] as { site_id?: string; zone_id?: string | null; team_key?: TeamKey; evidence_required?: boolean; assigned_user_open_id?: string | null } | undefined;
      if (!task?.site_id) throw new TRPCError({ code: "NOT_FOUND", message: "RETAIL_CLOSURE_TASK_NOT_FOUND" });
      if (!isOwner(ctx) && task.assigned_user_open_id !== ctx.user.openId) {
        const access = await db.execute(sql`SELECT 1 FROM retail_user_access_scopes WHERE tenant_id=${ctx.tenantId} AND user_open_id=${ctx.user.openId} AND status='ACTIVE' AND active_from <= now() AND (expires_at IS NULL OR expires_at > now()) LIMIT 1`);
        if (!access.rows[0]) throw new TRPCError({ code: "FORBIDDEN", message: "RETAIL_CLOSURE_TASK_SCOPE_FORBIDDEN" });
      }
      if (input.status === "VERIFIED" && task.evidence_required) {
        const sourceForTeam: Partial<Record<TeamKey, SourceClass>> = {
          CASHIER_POS: "POS", ACCOUNTING_RECONCILIATION: "ACCOUNTING", RECEIVING: "RECEIPT", VEHICLE_DELIVERY: "TRANSFER",
          COLD_CHAIN: "PHYSICAL", BEVERAGES: "PHYSICAL", SHELF_GROCERY: "PHYSICAL", WAREHOUSE: "PHYSICAL",
        };
        const requiredSource = task.team_key ? sourceForTeam[task.team_key] : undefined;
        const evidence = await db.execute(sql`
          SELECT 1 FROM retail_closure_observations
          WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid AND site_id=${task.site_id}::uuid
            AND (${task.zone_id ?? null}::uuid IS NULL OR zone_id=${task.zone_id ?? null}::uuid)
            AND truth_status='OBSERVED'
            AND source_reference_hash IS NOT NULL
            AND (${requiredSource ?? null}::text IS NULL OR source_class=${requiredSource ?? null})
            AND (source_class NOT IN ('PHYSICAL','CAMERA_EVENT','AGENT') OR evidence_hash IS NOT NULL)
          LIMIT 1
        `);
        if (!evidence.rows[0]) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "TASK_VERIFICATION_EVIDENCE_REQUIRED" });
      }
      await db.execute(sql`
        UPDATE retail_closure_tasks SET status=${input.status},completed_at=CASE WHEN ${input.status}='VERIFIED' THEN now() ELSE NULL END,updated_at=now()
        WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid AND task_id=${input.taskId}::uuid
      `);
      await audit(ctx, "retail_closure_task_status_changed", "retail_closure_task", input.taskId, { closureId: input.closureId, status: input.status });
      return { taskId: input.taskId, status: input.status };
    }),

  resolveDiscrepancy: admittedTenantProcedure
    .input(z.object({ closureId: z.string().uuid(), discrepancyId: z.string().uuid(), resolution: z.enum(["RESOLVED", "DISMISSED_WITH_EVIDENCE"]), evidenceHash: z.string().regex(/^[a-f0-9]{64}$/i), note: z.string().trim().min(3).max(1000) }))
    .mutation(async ({ ctx, input }) => {
      await requireReviewAccess(ctx); const db = await dbOrThrow();
      const resolutionDetail = { evidenceHash: input.evidenceHash.toLowerCase(), note: input.note, resolvedBy: ctx.user.id, resolvedAt: new Date().toISOString() };
      const result = await db.execute(sql`
        UPDATE retail_closure_discrepancies
        SET status=${input.resolution},resolved_at=now(),detail=detail || ${JSON.stringify({ resolution: resolutionDetail })}::jsonb
        WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid AND discrepancy_id=${input.discrepancyId}::uuid AND status IN ('OPEN','REVIEW_REQUIRED')
        RETURNING discrepancy_id
      `);
      if (!result.rows[0]) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "DISCREPANCY_NOT_OPEN" });
      await audit(ctx, "retail_closure_discrepancy_resolved", "retail_closure_discrepancy", input.discrepancyId, { closureId: input.closureId, resolution: input.resolution });
      return { discrepancyId: input.discrepancyId, status: input.resolution };
    }),

  recordConnectorHealth: admittedTenantProcedure
    .input(z.object({ closureId: z.string().uuid(), contractId: z.string().uuid(), healthStatus: z.enum(["READ_OK", "DEGRADED", "FAILED"]), capabilityScopes: z.array(z.string().trim().min(1).max(96)).max(64), evidenceHash: z.string().regex(/^[a-f0-9]{64}$/i), observedAt: z.string().datetime() }))
    .mutation(async ({ ctx, input }) => {
      ownerContext(ctx); const db = await dbOrThrow(); await closureRow(ctx.tenantId, input.closureId);
      const contract = await db.execute(sql`
        SELECT provider_key,state FROM retail_connector_contracts
        WHERE tenant_id=${ctx.tenantId} AND contract_id=${input.contractId}::uuid AND disabled_at IS NULL LIMIT 1
      `);
      const row = contract.rows[0] as { provider_key?: string; state?: string } | undefined;
      if (!row?.provider_key) throw new TRPCError({ code: "NOT_FOUND", message: "CONNECTOR_CONTRACT_NOT_FOUND" });
      if (row.state !== "APPROVED_READ_ONLY") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "CONNECTOR_NOT_APPROVED_READ_ONLY" });
      const observedAt = new Date(input.observedAt);
      if (observedAt.getTime() > Date.now() + 300_000) throw new TRPCError({ code: "BAD_REQUEST", message: "CONNECTOR_HEALTH_OBSERVED_AT_IN_FUTURE" });
      const receiptId = randomUUID();
      await db.execute(sql`
        INSERT INTO retail_closure_connector_receipts
          (receipt_id,tenant_id,closure_id,contract_id,provider_key,health_status,capability_scopes,evidence_hash,observed_at,recorded_by)
        VALUES
          (${receiptId},${ctx.tenantId},${input.closureId}::uuid,${input.contractId}::uuid,${row.provider_key},${input.healthStatus},${JSON.stringify(uniqueStrings(input.capabilityScopes))}::jsonb,${input.evidenceHash.toLowerCase()},${input.observedAt}::timestamptz,${ctx.user.id})
        ON CONFLICT (tenant_id,closure_id,contract_id,evidence_hash) DO NOTHING
      `);
      await audit(ctx, "retail_closure_connector_health_recorded", "retail_closure", input.closureId, { providerKey: row.provider_key, healthStatus: input.healthStatus, capabilityScopes: uniqueStrings(input.capabilityScopes) });
      return { receiptId, providerKey: row.provider_key, healthStatus: input.healthStatus, providerSecretStored: false as const };
    }),

  setSourceCutoff: admittedTenantProcedure
    .input(z.object({ closureId: z.string().uuid(), cutoffAt: z.string().datetime().optional() }))
    .mutation(async ({ ctx, input }) => {
      ownerContext(ctx); const db = await dbOrThrow(); const cutoff = input.cutoffAt ? new Date(input.cutoffAt) : new Date();
      if (cutoff.getTime() > Date.now() + 300_000) throw new TRPCError({ code: "BAD_REQUEST", message: "SOURCE_CUTOFF_IN_FUTURE" });
      await db.execute(sql`UPDATE retail_closure_sessions SET source_cutoff_at=${cutoff.toISOString()}::timestamptz,updated_at=now() WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid`);
      await audit(ctx, "retail_closure_source_cutoff_set", "retail_closure", input.closureId, { cutoffAt: cutoff.toISOString() });
      return { closureId: input.closureId, cutoffAt: cutoff.toISOString() };
    }),

  summary: admittedTenantProcedure
    .input(z.object({ closureId: z.string().uuid() }))
    .query(async ({ ctx, input }) => readiness(ctx.tenantId, input.closureId)),

  listPlan: admittedTenantProcedure
    .input(z.object({ closureId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const db = await dbOrThrow(); await closureRow(ctx.tenantId, input.closureId);
      const [sites, zones, discrepancies] = await Promise.all([
        db.execute(sql`SELECT site_id,site_ref,site_type,display_name,branch_id,warehouse_id,vehicle_id,canonical_link_status,status FROM retail_closure_sites WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid ORDER BY site_ref`),
        db.execute(sql`SELECT zone_id,site_id,zone_ref,zone_type,default_team_key,aisle_ref,bay_ref,shelf_ref,position_ref,status FROM retail_closure_zones WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid ORDER BY site_id,zone_ref`),
        db.execute(sql`SELECT discrepancy_id,site_id,zone_id,sku_ref,code,severity,status,detail,created_at,resolved_at FROM retail_closure_discrepancies WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid ORDER BY CASE severity WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END,created_at`),
      ]);
      return { sites: sites.rows, zones: zones.rows, discrepancies: discrepancies.rows };
    }),

  finalize: admittedTenantProcedure
    .input(z.object({ closureId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      ownerContext(ctx); const db = await dbOrThrow(); const state = await readiness(ctx.tenantId, input.closureId);
      if (!state.canClose) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "RETAIL_CLOSURE_GATES_NOT_SATISFIED", cause: state.gates });
      await db.execute(sql`UPDATE retail_closure_sessions SET status='CLOSED_VERIFIED',updated_at=now() WHERE tenant_id=${ctx.tenantId} AND closure_id=${input.closureId}::uuid AND status <> 'CLOSED_VERIFIED'`);
      await audit(ctx, "retail_closure_verified", "retail_closure", input.closureId, { gates: state.gates, counts: state.counts });
      return { closureId: input.closureId, status: "CLOSED_VERIFIED" as const, evidenceOnly: true as const };
    }),
});