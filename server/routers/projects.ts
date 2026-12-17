import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import {
  canViewProjectFiles, projectFileMetadata, projectFilesPerPage, projectFileViews,
} from "../../shared/project-files";
import { admittedEnterpriseProcedure, enterpriseProcedure, router } from "../_core/trpc";
import { requireDb, resolveTenantId } from "./_helpers";

const projectsProcedure = enterpriseProcedure("construction", "projects");
const projectStatus = z.string().trim().min(1).max(32);
const taskStatus = z.string().trim().min(1).max(32);
const taskPriority = z.string().trim().min(1).max(32);
const optionalDate = z.string().date().optional();

async function rows<T = Record<string, unknown>>(
  statement: ReturnType<typeof sql>,
): Promise<T[]> {
  const db = await requireDb();
  const result = await db.execute(statement);
  return (result.rows ?? []) as T[];
}

function asNumber(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export const projectsRouter = router({
  projectFiles: admittedEnterpriseProcedure("construction", "projects")
    .input(z.object({
      scope: z.string().min(1).max(64),
      view: z.enum(projectFileViews),
      page: z.number().int().min(1).max(1000000),
      search: z.string().trim().max(120),
    }).strict())
    .query(async ({ ctx, input }) => {
      const { tenantId, enterpriseAccess } = ctx;
      if (tenantId !== input.scope || enterpriseAccess.tenantId !== tenantId
        || !canViewProjectFiles(enterpriseAccess.enabledModules, enterpriseAccess.permissions)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "لا تملك صلاحية قراءة مستندات المشاريع." });
      }
      // Only an explicit document link to a project in this tenant qualifies.
      const types = {
        contract: sql`lower(d.doc_type) IN ('contract','project_contract','عقد','عقد مشروع')`,
        boq: sql`lower(d.doc_type) IN ('boq','bill_of_quantities','جدول كميات','جدول الكميات')`,
        progress: sql`lower(d.doc_type) IN ('progress_claim','مستخلص','مستخلص مشروع')`,
        quality: sql`lower(d.doc_type) IN ('quality_safety','quality_report','safety_report','تقرير جودة','تقرير سلامة')`,
      };
      const db = await requireDb();
      const found = await db.execute(sql`
        SELECT d.id::text AS id, p.id AS project_id, p.name AS project_name,
          d.doc_type, d.title, d.created_at,
          (NULLIF(btrim(d.storage_key),'') IS NOT NULL) AS has_pointer,
          (COALESCE(NULLIF(btrim(d.sha256_hash),''),NULLIF(btrim(d.file_hash),'')) IS NOT NULL) AS has_hash
        FROM projects p
        INNER JOIN documents d ON d.tenant_id=p.tenant_id AND d.entity_id=p.id
          AND lower(d.entity_type) IN ('project','projects')
        WHERE p.tenant_id=${tenantId} AND ${types[input.view]}
          AND (${input.search}='' OR strpos(lower(p.name),lower(${input.search}))>0
            OR strpos(lower(coalesce(d.title,'')),lower(${input.search}))>0
            OR p.id::text=${input.search} OR d.id::text=${input.search})
        ORDER BY d.created_at DESC, d.id DESC
        LIMIT ${projectFilesPerPage+1} OFFSET ${(input.page-1)*projectFilesPerPage}
      `);
      const page = found.rows as Record<string, unknown>[];
      return {
        tenantId, view: input.view, search: input.search, page: input.page,
        items: page.slice(0, projectFilesPerPage).map(projectFileMetadata),
        hasMore: page.length > projectFilesPerPage,
      };
    }),

  list: projectsProcedure
    .input(
      z.object({
        status: projectStatus.optional(),
        search: z.string().trim().max(120).optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);
      const statusFilter = input.status
        ? sql`AND p.status = ${input.status}`
        : sql``;
      const searchFilter = input.search
        ? sql`AND p.name ILIKE ${`%${input.search}%`}`
        : sql``;

      return rows(sql`
        SELECT
          p.id, p.tenant_id, p.name, p.description, p.status,
          p.start_date, p.end_date, p.budget, p.spent, p.progress,
          p.manager, p.created_at, p.updated_at
        FROM projects p
        WHERE p.tenant_id = ${tenantId}
          ${statusFilter}
          ${searchFilter}
        ORDER BY p.created_at DESC, p.id DESC
        LIMIT 50
      `);
    }),

  create: projectsProcedure
    .input(
      z
        .object({
          name: z.string().trim().min(2).max(256),
          description: z.string().trim().max(4_000).optional(),
          status: projectStatus.default("active"),
          budget: z.number().finite().min(0).max(999_999_999_999).optional(),
          contractValue: z.number().finite().min(0).max(999_999_999_999).optional(),
          startDate: optionalDate,
          endDate: optionalDate,
          manager: z.string().trim().max(128).optional(),
        })
        .refine(
          (value) =>
            !value.startDate ||
            !value.endDate ||
            value.startDate <= value.endDate,
          {
            message: "تاريخ نهاية المشروع لا يمكن أن يسبق تاريخ البداية",
            path: ["endDate"],
          },
        ),
    )
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);
      const budget = input.budget ?? input.contractValue ?? 0;
      const created = await rows<{ id: number }>(sql`
        INSERT INTO projects (
          tenant_id, name, description, status, start_date, end_date,
          budget, spent, progress, manager, created_at, updated_at
        )
        VALUES (
          ${tenantId}, ${input.name}, ${input.description ?? null},
          ${input.status}, ${input.startDate ?? null}::date,
          ${input.endDate ?? null}::date, ${budget}, 0, 0,
          ${input.manager ?? null}, NOW(), NOW()
        )
        RETURNING id
      `);
      const id = Number(created[0]?.id ?? 0);
      if (!id) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "تعذر إنشاء المشروع",
        });
      }
      return { success: true as const, id };
    }),

  updateProgress: projectsProcedure
    .input(
      z.object({
        id: z.number().int().positive(),
        progress: z.number().int().min(0).max(100),
        status: projectStatus.optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);
      const updated = input.status
        ? await rows<{ id: number }>(sql`
            UPDATE projects
            SET progress = ${input.progress},
                status = ${input.status},
                updated_at = NOW()
            WHERE id = ${input.id} AND tenant_id = ${tenantId}
            RETURNING id
          `)
        : await rows<{ id: number }>(sql`
            UPDATE projects
            SET progress = ${input.progress},
                updated_at = NOW()
            WHERE id = ${input.id} AND tenant_id = ${tenantId}
            RETURNING id
          `);

      if (!updated.length) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "المشروع غير موجود داخل المؤسسة الحالية",
        });
      }
      return { success: true as const };
    }),

  listTasks: projectsProcedure
    .input(
      z.object({
        projectId: z.number().int().positive(),
        status: taskStatus.optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);
      const statusFilter = input.status
        ? sql`AND t.status = ${input.status}`
        : sql``;

      return rows(sql`
        SELECT
          t.id, t.tenant_id, t.project_id, t.title, t.description,
          t.status, t.priority, t.due_date, t.assigned_to,
          t.created_at, t.updated_at, e.name AS assignee_name
        FROM project_tasks t
        JOIN projects p
          ON p.id = t.project_id
         AND p.tenant_id = t.tenant_id
        LEFT JOIN employees e
          ON e.id = t.assigned_to
         AND e.tenant_id = t.tenant_id
        WHERE t.tenant_id = ${tenantId}
          AND p.tenant_id = ${tenantId}
          AND t.project_id = ${input.projectId}
          ${statusFilter}
        ORDER BY t.due_date ASC NULLS LAST, t.id ASC
        LIMIT 100
      `);
    }),

  createTask: projectsProcedure
    .input(
      z.object({
        projectId: z.number().int().positive(),
        title: z.string().trim().min(2).max(256),
        description: z.string().trim().max(4_000).optional(),
        assignedTo: z.number().int().positive().optional(),
        status: taskStatus.default("todo"),
        priority: taskPriority.default("medium"),
        dueDate: optionalDate,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);

      if (input.assignedTo) {
        const employee = await rows<{ id: number }>(sql`
          SELECT id
          FROM employees
          WHERE id = ${input.assignedTo}
            AND tenant_id = ${tenantId}
            AND status <> 'terminated'
          LIMIT 1
        `);
        if (!employee.length) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "الموظف المسند إليه غير موجود داخل المؤسسة الحالية",
          });
        }
      }

      const created = await rows<{ id: number }>(sql`
        INSERT INTO project_tasks (
          project_id, tenant_id, title, description, assigned_to,
          status, priority, due_date, created_at, updated_at
        )
        SELECT
          p.id, ${tenantId}, ${input.title}, ${input.description ?? null},
          ${input.assignedTo ?? null}, ${input.status}, ${input.priority},
          ${input.dueDate ?? null}::date, NOW(), NOW()
        FROM projects p
        WHERE p.id = ${input.projectId}
          AND p.tenant_id = ${tenantId}
        RETURNING id
      `);

      const id = Number(created[0]?.id ?? 0);
      if (!id) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "المشروع غير موجود داخل المؤسسة الحالية",
        });
      }
      return { success: true as const, id };
    }),

  getStats: projectsProcedure.query(async ({ ctx }) => {
    const tenantId = resolveTenantId(ctx.user);
    const result = await rows<{
      total: number | string;
      active: number | string;
      completed: number | string;
      total_budget: number | string;
      total_spent: number | string;
      avg_progress: number | string;
    }>(sql`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status = 'active')::int AS active,
        COUNT(*) FILTER (WHERE status = 'completed')::int AS completed,
        COALESCE(SUM(budget), 0) AS total_budget,
        COALESCE(SUM(spent), 0) AS total_spent,
        COALESCE(AVG(progress), 0) AS avg_progress
      FROM projects
      WHERE tenant_id = ${tenantId}
    `);
    const stats = result[0] ?? {
      total: 0,
      active: 0,
      completed: 0,
      total_budget: 0,
      total_spent: 0,
      avg_progress: 0,
    };
    return {
      total: asNumber(stats.total),
      active: asNumber(stats.active),
      completed: asNumber(stats.completed),
      totalBudget: asNumber(stats.total_budget),
      totalSpent: asNumber(stats.total_spent),
      avgProgress: asNumber(stats.avg_progress),
    };
  }),
});