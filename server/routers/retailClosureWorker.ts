import { createHash, randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { admittedTenantProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { recordAuditEvent } from "../auth/auditRecorder";

const taskStatuses = ["PENDING", "IN_PROGRESS", "REVIEW_REQUIRED", "VERIFIED", "BLOCKED"] as const;
const sourceClasses = ["PHYSICAL", "INVENTORY", "POS", "ACCOUNTING", "RECEIPT", "TRANSFER", "CAMERA_EVENT", "SIGNED_EXPORT"] as const;
type TaskStatus = (typeof taskStatuses)[number];
type SourceClass = (typeof sourceClasses)[number];
type TeamKey = "RECEIVING" | "COLD_CHAIN" | "BEVERAGES" | "SHELF_GROCERY" | "WAREHOUSE" | "CASHIER_POS" | "ACCOUNTING_RECONCILIATION" | "VEHICLE_DELIVERY" | "EVIDENCE_REVIEW";

type TaskRow = {
  task_id: string;
  site_id: string;
  zone_id: string | null;
  team_key: TeamKey;
  task_type: string;
  assigned_user_open_id: string | null;
  evidence_required: boolean;
  status: TaskStatus;
  site_type: "STORE" | "WAREHOUSE" | "VEHICLE";
  branch_id: number | null;
  warehouse_id: number | null;
};

type ScopeRow = {
  role_key: string;
  branch_id: number | null;
  warehouse_id: number | null;
  permitted_actions: unknown;
};

const teamSources: Record<TeamKey, readonly SourceClass[]> = {
  RECEIVING: ["RECEIPT", "PHYSICAL"],
  COLD_CHAIN: ["PHYSICAL"],
  BEVERAGES: ["PHYSICAL"],
  SHELF_GROCERY: ["PHYSICAL"],
  WAREHOUSE: ["PHYSICAL", "INVENTORY"],
  CASHIER_POS: ["POS"],
  ACCOUNTING_RECONCILIATION: ["ACCOUNTING"],
  VEHICLE_DELIVERY: ["TRANSFER", "PHYSICAL"],
  EVIDENCE_REVIEW: ["PHYSICAL", "INVENTORY", "CAMERA_EVENT", "SIGNED_EXPORT"],
};

const nextStatuses: Record<TaskStatus, readonly TaskStatus[]> = {
  PENDING: ["IN_PROGRESS", "BLOCKED"],
  IN_PROGRESS: ["VERIFIED", "REVIEW_REQUIRED", "BLOCKED"],
  REVIEW_REQUIRED: ["IN_PROGRESS", "VERIFIED", "BLOCKED"],
  BLOCKED: ["IN_PROGRESS", "REVIEW_REQUIRED"],
  VERIFIED: [],
};

function sha(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
function actions(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}
function scopeHas(scope: ScopeRow, action: string): boolean {
  return actions(scope.permitted_actions).includes(action);
}
function siteMatches(scope: ScopeRow, task: TaskRow): boolean {
  if (task.site_type === "STORE") return task.branch_id !== null && scope.branch_id === task.branch_id;
  if (task.site_type === "WAREHOUSE") return task.warehouse_id !== null && scope.warehouse_id === task.warehouse_id;
  return false;
}

async function dbOrThrow() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
  return db;
}

async function audit(ctx: { tenantId: string; user: { id: number } }, action: string, entityId: string, metadata: Record<string, unknown>) {
  await recordAuditEvent({
    userId: ctx.user.id,
    tenantId: ctx.tenantId,
    action,
    entityType: "retail_closure_task",
    entityId,
    metadata,
    auditStatus: "success",
  });
}

async function workerScopes(ctx: { tenantId: string; user: { openId: string } }): Promise<ScopeRow[]> {
  const db = await dbOrThrow();
  const membership = await db.execute(sql`
    SELECT 1 FROM tenant_memberships
    WHERE tenant_id=${ctx.tenantId} AND user_open_id=${ctx.user.openId} AND status='active'
    LIMIT 1
  `);
  if (!membership.rows[0]) throw new TRPCError({ code: "FORBIDDEN", message: "ACTIVE_TENANT_MEMBER_REQUIRED" });
  const result = await db.execute(sql`
    SELECT role_key,branch_id,warehouse_id,permitted_actions
    FROM retail_user_access_scopes
    WHERE tenant_id=${ctx.tenantId} AND user_open_id=${ctx.user.openId}
      AND status='ACTIVE' AND active_from <= now() AND (expires_at IS NULL OR expires_at > now())
  `);
  return result.rows as ScopeRow[];
}

function hasTaskAuthority(task: TaskRow, openId: string, scopes: readonly ScopeRow[]): boolean {
  if (task.assigned_user_open_id === openId) return true;
  // Current operational scopes have no vehicle_id. Fleet tasks therefore require
  // an explicit owner assignment instead of inferring authority from a null branch.
  if (task.site_type === "VEHICLE") return false;

  return scopes.some((scope) => {
    if (task.team_key === "ACCOUNTING_RECONCILIATION") {
      return scope.role_key === "CENTRAL_ACCOUNTANT" && scopeHas(scope, "MATCH_INVOICE");
    }
    if (task.team_key === "EVIDENCE_REVIEW") {
      return scope.role_key === "DATA_REVIEWER" && scopeHas(scope, "REVIEW_DATA_EXCEPTION");
    }
    if (!siteMatches(scope, task)) return false;
    if (["COLD_CHAIN", "BEVERAGES", "SHELF_GROCERY", "WAREHOUSE"].includes(task.team_key)) {
      return scope.role_key === "STOCK_AUDITOR" && scopeHas(scope, "REVIEW_STOCK");
    }
    if (task.team_key === "RECEIVING") {
      return (scope.role_key === "CASHIER_BUYER" && scopeHas(scope, "RECEIVE_PURCHASE"))
        || (scope.role_key === "STOCK_AUDITOR" && scopeHas(scope, "REVIEW_STOCK"));
    }
    if (task.team_key === "CASHIER_POS") {
      return (scope.role_key === "CASHIER_BUYER" && scopeHas(scope, "DECLARE_SHIFT_CLOSE"))
        || (scope.role_key === "SHIFT_REVIEWER" && scopeHas(scope, "REVIEW_SHIFT_CLOSE"));
    }
    return false;
  });
}

async function loadTask(tenantId: string, closureId: string, taskId: string): Promise<TaskRow> {
  const db = await dbOrThrow();
  const result = await db.execute(sql`
    SELECT t.task_id,t.site_id,t.zone_id,t.team_key,t.task_type,t.assigned_user_open_id,t.evidence_required,t.status,
           s.site_type,s.branch_id,s.warehouse_id
    FROM retail_closure_tasks t
    JOIN retail_closure_sites s
      ON s.tenant_id=t.tenant_id AND s.closure_id=t.closure_id AND s.site_id=t.site_id
    WHERE t.tenant_id=${tenantId} AND t.closure_id=${closureId}::uuid AND t.task_id=${taskId}::uuid
    LIMIT 1
  `);
  const row = result.rows[0] as TaskRow | undefined;
  if (!row?.task_id) throw new TRPCError({ code: "NOT_FOUND", message: "RETAIL_CLOSURE_TASK_NOT_FOUND" });
  return row;
}

async function requireTaskAuthority(ctx: { tenantId: string; user: { openId: string } }, task: TaskRow): Promise<void> {
  const scopes = await workerScopes(ctx);
  if (!hasTaskAuthority(task, ctx.user.openId, scopes)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "RETAIL_CLOSURE_TASK_SCOPE_FORBIDDEN" });
  }
}

export const retailClosureWorkerRouter = router({
  myTasks: admittedTenantProcedure
    .input(z.object({ closureId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const db = await dbOrThrow();
      const scopes = await workerScopes(ctx);
      const result = await db.execute(sql`
        SELECT t.task_id,t.site_id,t.zone_id,t.team_key,t.task_type,t.assigned_user_open_id,t.evidence_required,t.status,
               s.site_ref,s.site_type,s.display_name,s.branch_id,s.warehouse_id,
               z.zone_ref,z.zone_type,z.aisle_ref,z.bay_ref,z.shelf_ref,z.position_ref
        FROM retail_closure_tasks t
        JOIN retail_closure_sites s
          ON s.tenant_id=t.tenant_id AND s.closure_id=t.closure_id AND s.site_id=t.site_id
        LEFT JOIN retail_closure_zones z
          ON z.tenant_id=t.tenant_id AND z.closure_id=t.closure_id AND z.site_id=t.site_id AND z.zone_id=t.zone_id
        WHERE t.tenant_id=${ctx.tenantId} AND t.closure_id=${input.closureId}::uuid
        ORDER BY t.status,t.team_key,s.site_ref,z.zone_ref NULLS FIRST
        LIMIT 5000
      `);
      const visible: Array<Record<string, unknown>> = [];
      for (const row of result.rows as Array<TaskRow & Record<string, unknown>>) {
        if (!hasTaskAuthority(row, ctx.user.openId, scopes)) continue;
        const { assigned_user_open_id: _assignee, branch_id: _branch, warehouse_id: _warehouse, ...safe } = row;
        visible.push(safe);
      }
      return visible;
    }),

  recordObservedEvidence: admittedTenantProcedure
    .input(z.object({
      closureId: z.string().uuid(),
      taskId: z.string().uuid(),
      sourceClass: z.enum(sourceClasses),
      skuRef: z.string().trim().min(1).max(160),
      quantity: z.number().finite().optional(),
      sourceDisplayValue: z.string().trim().max(96).optional(),
      sourceReference: z.string().trim().min(1).max(512),
      evidenceHash: z.string().regex(/^[a-f0-9]{64}$/i),
      observedAt: z.string().datetime(),
      note: z.string().trim().max(1000).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const task = await loadTask(ctx.tenantId, input.closureId, input.taskId);
      await requireTaskAuthority(ctx, task);
      if (!teamSources[task.team_key].includes(input.sourceClass)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "SOURCE_CLASS_NOT_ALLOWED_FOR_TASK_TEAM" });
      }
      if (input.quantity === undefined && !input.sourceDisplayValue) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "OBSERVED_VALUE_REQUIRED" });
      }
      const observedAt = new Date(input.observedAt);
      if (observedAt.getTime() > Date.now() + 300_000) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "SOURCE_OBSERVED_AT_IN_FUTURE" });
      }
      const db = await dbOrThrow();
      const referenceHash = sha(input.sourceReference);
      const evidenceHash = input.evidenceHash.toLowerCase();
      const observationKey = sha([input.closureId, task.site_id, task.zone_id ?? "SITE", input.sourceClass, input.skuRef, referenceHash, evidenceHash].join("|"));
      const observationId = randomUUID();
      const inserted = await db.execute(sql`
        INSERT INTO retail_closure_observations
          (observation_id,tenant_id,closure_id,site_id,zone_id,observation_key,source_class,truth_status,sku_ref,quantity,
           source_display_value,source_reference_hash,source_observed_at,evidence_hash,note,created_by)
        VALUES
          (${observationId},${ctx.tenantId},${input.closureId}::uuid,${task.site_id}::uuid,${task.zone_id}::uuid,${observationKey},${input.sourceClass},'OBSERVED',
           ${input.skuRef},${input.quantity ?? null},${input.sourceDisplayValue ?? null},${referenceHash},${input.observedAt}::timestamptz,${evidenceHash},${input.note ?? null},${ctx.user.id})
        ON CONFLICT (tenant_id,closure_id,observation_key) DO NOTHING
        RETURNING observation_id
      `);
      const actual = (inserted.rows[0] as { observation_id?: string } | undefined)?.observation_id ?? null;
      await audit(ctx, actual ? "retail_closure_worker_evidence_recorded" : "retail_closure_worker_evidence_deduplicated", input.taskId, {
        closureId: input.closureId, sourceClass: input.sourceClass, skuRef: input.skuRef, duplicateSuppressed: !actual,
      });
      return { observationId: actual, duplicateSuppressed: !actual, truthStatus: "OBSERVED" as const, sourceReferencePersisted: false as const };
    }),

  setTaskStatus: admittedTenantProcedure
    .input(z.object({ closureId: z.string().uuid(), taskId: z.string().uuid(), status: z.enum(taskStatuses) }))
    .mutation(async ({ ctx, input }) => {
      const task = await loadTask(ctx.tenantId, input.closureId, input.taskId);
      await requireTaskAuthority(ctx, task);
      if (!nextStatuses[task.status].includes(input.status)) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "RETAIL_CLOSURE_TASK_TRANSITION_FORBIDDEN" });
      }
      const db = await dbOrThrow();
      if (input.status === "VERIFIED") {
        const evidence = await db.execute(sql`
          SELECT source_class
          FROM retail_closure_observations
          WHERE tenant_id=${ctx.tenantId}
            AND closure_id=${input.closureId}::uuid
            AND site_id=${task.site_id}::uuid
            AND (${task.zone_id}::uuid IS NULL OR zone_id=${task.zone_id}::uuid)
            AND truth_status='OBSERVED'
            AND evidence_hash IS NOT NULL
          ORDER BY created_at DESC
          LIMIT 200
        `);
        const allowedSources = teamSources[task.team_key];
        const hasEvidence = (evidence.rows as Array<{ source_class?: unknown }>).some((row) => allowedSources.includes(String(row.source_class) as SourceClass));
        if (!hasEvidence) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "TASK_VERIFICATION_EVIDENCE_REQUIRED" });
        }
      }
      const changed = await db.execute(sql`
        UPDATE retail_closure_tasks
        SET status=${input.status},
            completed_at=CASE WHEN ${input.status}='VERIFIED' THEN now() ELSE NULL END,
            updated_at=now()
        WHERE tenant_id=${ctx.tenantId}
          AND closure_id=${input.closureId}::uuid
          AND task_id=${input.taskId}::uuid
          AND status=${task.status}
        RETURNING task_id
      `);
      if (!changed.rows[0]) throw new TRPCError({ code: "CONFLICT", message: "RETAIL_CLOSURE_TASK_CHANGED_CONCURRENTLY" });
      await audit(ctx, "retail_closure_worker_task_status_changed", input.taskId, { closureId: input.closureId, from: task.status, to: input.status });
      return { taskId: input.taskId, status: input.status };
    }),
});
