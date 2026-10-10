import { randomUUID } from "node:crypto";
import type { Express, Request, Response } from "express";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { recordAuditEvent } from "../auth/auditRecorder";
import {
  AUTOMATION_EVENTS,
  compileTaskBlueprint,
} from "../capabilities/dynamicCapabilityKernel";
import { createContext } from "../_core/context";
import { resolveTenantId } from "../_core/tenant";
import { getDb } from "../db";
import { getModuleForRoute, getUserPermissions, hasPermission } from "../auth/rbac";
import { isPlatformOwnerIdentity } from "../auth/platformOwner";
import { isPlatformOwnerRoute } from "../../shared/platform-owner-routes";

const createTaskSchema = z.object({
  event: z.enum(AUTOMATION_EVENTS),
  entityRef: z.string().trim().regex(/^[A-Za-z0-9._:-]{1,128}$/),
});

const listTaskSchema = z.object({
  status: z.enum(["PENDING", "IN_PROGRESS", "COMPLETED", "CANCELLED"]).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

const updateTaskSchema = z.object({
  status: z.enum(["IN_PROGRESS", "COMPLETED", "CANCELLED"]),
  takeOwnership: z.boolean().optional().default(false),
});

function noStore(res: Response) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.setHeader("Pragma", "no-cache");
}

function stripProductionBearer(req: Request) {
  if (process.env.NODE_ENV === "production" && process.env.HRB_ALLOW_BEARER_AUTH !== "true") {
    delete req.headers.authorization;
  }
}

async function authenticatedScope(req: Request, res: Response) {
  stripProductionBearer(req);
  const ctx = await createContext({ req, res });
  if (!ctx.user) return null;
  return { user: ctx.user, tenantId: resolveTenantId(ctx.user) };
}

async function requireDb() {
  const db = await getDb();
  if (!db) throw new Error("DATABASE_UNAVAILABLE");
  return db;
}

function mayOperateTasks(role: string | null | undefined) {
  return role === "admin" || role === "operations_manager";
}

export function registerAutomationTaskRoutes(app: Express) {
  app.get("/api/tasks/automation", async (req, res) => {
    try {
      noStore(res);
      const scope = await authenticatedScope(req, res);
      if (!scope) return res.status(401).json({ ok: false, error: "UNAUTHORIZED" });
      if (isPlatformOwnerIdentity(scope.user)) return res.status(403).json({ ok: false, error: "TENANT_TASK_SCOPE_REQUIRED" });
      const role = scope.user.role === "admin" ? "admin" : scope.user.tenantRole || scope.user.role;
      const permissions = await getUserPermissions(role, scope.tenantId);
      if (!hasPermission(permissions, "dashboard")) return res.status(403).json({ ok: false, error: "TASK_PERMISSION_REQUIRED" });
      const input = listTaskSchema.safeParse(req.query);
      if (!input.success) return res.status(400).json({ ok: false, error: "INVALID_TASK_FILTER" });
      const db = await requireDb();
      const result = await db.execute(sql`
        SELECT task_id AS "taskId", event, entity_ref AS "entityRef", title, priority, status,
               action_target AS "actionTarget", due_at AS "dueAt", assigned_to AS "assignedTo",
               created_at AS "createdAt", updated_at AS "updatedAt"
        FROM capability_tasks
        WHERE tenant_id = ${scope.tenantId}
          AND (${input.data.status ?? null}::varchar IS NULL OR status = ${input.data.status ?? null})
        ORDER BY
          CASE priority WHEN 'CRITICAL' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'NORMAL' THEN 2 ELSE 3 END,
          due_at ASC,
          created_at DESC
        LIMIT ${input.data.limit}
      `);
      const tasks = result.rows.filter(row => {
        const target = (row as { actionTarget?: unknown }).actionTarget;
        return typeof target === "string" && /^\/[A-Za-z0-9/_-]+$/.test(target)
          && !isPlatformOwnerRoute(target)
          && hasPermission(permissions, getModuleForRoute(target));
      });
      return res.status(200).json({ ok: true, tasks });
    } catch {
      return res.status(503).json({ ok: false, error: "TASK_LIST_UNAVAILABLE" });
    }
  });

  app.post("/api/tasks/automation", async (req, res) => {
    try {
      noStore(res);
      if (req.header("x-hrb-task")?.trim().toLowerCase() !== "create") {
        return res.status(400).json({ ok: false, error: "HRB_TASK_HEADER_REQUIRED" });
      }
      const scope = await authenticatedScope(req, res);
      if (!scope) return res.status(401).json({ ok: false, error: "UNAUTHORIZED" });
      if (!mayOperateTasks(scope.user.role)) return res.status(403).json({ ok: false, error: "TASK_OPERATOR_REQUIRED" });
      const input = createTaskSchema.safeParse(req.body);
      if (!input.success) return res.status(400).json({ ok: false, error: "INVALID_TASK_REQUEST" });
      const blueprint = compileTaskBlueprint({
        tenantId: scope.tenantId,
        event: input.data.event,
        entityRef: input.data.entityRef,
      });
      const db = await requireDb();
      const proposedTaskId = randomUUID();
      const result = await db.execute(sql`
        INSERT INTO capability_tasks
          (task_id, tenant_id, event, entity_ref, dedupe_key, title, priority, status,
           action_target, due_at, created_by)
        VALUES
          (${proposedTaskId}::uuid, ${scope.tenantId}, ${blueprint.event}, ${blueprint.entityRef},
           ${blueprint.dedupeKey}, ${blueprint.title}, ${blueprint.priority}, 'PENDING',
           ${blueprint.actionTarget}, ${blueprint.dueAt}::timestamptz, ${Number(scope.user.id)})
        ON CONFLICT (tenant_id, dedupe_key)
          WHERE status IN ('PENDING', 'IN_PROGRESS')
        DO UPDATE SET
          due_at = LEAST(capability_tasks.due_at, EXCLUDED.due_at),
          updated_at = now()
        RETURNING task_id AS "taskId", event, entity_ref AS "entityRef", title, priority, status,
                  action_target AS "actionTarget", due_at AS "dueAt", assigned_to AS "assignedTo",
                  (task_id = ${proposedTaskId}::uuid) AS created
      `);
      const row = result.rows[0] as { taskId?: string; created?: boolean; [key: string]: unknown } | undefined;
      if (!row?.taskId) return res.status(503).json({ ok: false, error: "TASK_CREATE_UNAVAILABLE" });
      await recordAuditEvent({
        action: row.created ? "capability_task_created" : "capability_task_deduplicated",
        entityType: "capability_task",
        entityId: row.taskId,
        userId: scope.user.id,
        tenantId: scope.tenantId,
        metadata: { event: blueprint.event, priority: blueprint.priority, dedupe: true },
      });
      return res.status(row.created ? 201 : 200).json({ ok: true, task: row });
    } catch {
      return res.status(503).json({ ok: false, error: "TASK_CREATE_UNAVAILABLE" });
    }
  });

  app.patch("/api/tasks/automation/:taskId", async (req, res) => {
    try {
      noStore(res);
      if (req.header("x-hrb-task")?.trim().toLowerCase() !== "update") {
        return res.status(400).json({ ok: false, error: "HRB_TASK_HEADER_REQUIRED" });
      }
      const scope = await authenticatedScope(req, res);
      if (!scope) return res.status(401).json({ ok: false, error: "UNAUTHORIZED" });
      if (!mayOperateTasks(scope.user.role)) return res.status(403).json({ ok: false, error: "TASK_OPERATOR_REQUIRED" });
      const taskId = z.string().uuid().safeParse(req.params.taskId);
      const input = updateTaskSchema.safeParse(req.body);
      if (!taskId.success || !input.success) return res.status(400).json({ ok: false, error: "INVALID_TASK_UPDATE" });
      const db = await requireDb();
      const result = await db.execute(sql`
        UPDATE capability_tasks
        SET status = ${input.data.status},
            assigned_to = CASE
              WHEN ${input.data.takeOwnership} THEN ${Number(scope.user.id)}
              ELSE assigned_to
            END,
            completed_at = CASE WHEN ${input.data.status} = 'COMPLETED' THEN now() ELSE NULL END,
            completed_by = CASE WHEN ${input.data.status} = 'COMPLETED' THEN ${Number(scope.user.id)} ELSE NULL END,
            cancelled_at = CASE WHEN ${input.data.status} = 'CANCELLED' THEN now() ELSE NULL END,
            cancelled_by = CASE WHEN ${input.data.status} = 'CANCELLED' THEN ${Number(scope.user.id)} ELSE NULL END,
            updated_at = now()
        WHERE task_id = ${taskId.data}::uuid
          AND tenant_id = ${scope.tenantId}
          AND status IN ('PENDING', 'IN_PROGRESS')
        RETURNING task_id AS "taskId", status, assigned_to AS "assignedTo", updated_at AS "updatedAt"
      `);
      const row = result.rows[0] as { taskId?: string; status?: string; assignedTo?: number } | undefined;
      if (!row?.taskId) return res.status(409).json({ ok: false, error: "TASK_NOT_ACTIVE_OR_NOT_FOUND" });
      await recordAuditEvent({
        action: "capability_task_status_changed",
        entityType: "capability_task",
        entityId: row.taskId,
        userId: scope.user.id,
        tenantId: scope.tenantId,
        metadata: { status: row.status, selfAssigned: Boolean(input.data.takeOwnership) },
      });
      return res.status(200).json({ ok: true, task: row });
    } catch {
      return res.status(503).json({ ok: false, error: "TASK_UPDATE_UNAVAILABLE" });
    }
  });
}
