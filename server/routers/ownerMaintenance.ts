import { resolveTenantId } from "../_core/tenant";
import { assertLegalDataAdmission } from "../_core/legalDataAdmission";
import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { platformOwnerProcedure, router } from "../_core/trpc";
import { getDb } from "../db";

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "DATABASE_UNAVAILABLE" });
  return db;
}

const maintenanceProcedure = platformOwnerProcedure.use(async ({ ctx, next }) => {
  const tenantId = resolveTenantId(ctx.user);
  await assertLegalDataAdmission(tenantId);
  return next({ ctx: { ...ctx, tenantId } });
});

function requireManager(user: { role: string }) {
  if (user.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "إدارة خطط الصيانة تتطلب مدير المؤسسة" });
  }
}

const priority = z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]);

export const ownerMaintenanceRouter = router({
  readiness: platformOwnerProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const result = await db.execute(sql`
      SELECT
        to_regclass('public.factory_maintenance_assets') IS NOT NULL AS assets,
        to_regclass('public.factory_maintenance_plans') IS NOT NULL AS plans,
        to_regclass('public.factory_maintenance_work_orders') IS NOT NULL AS orders
    `);
    return { customerVisible: false as const, ...(result.rows[0] as { assets: boolean; plans: boolean; orders: boolean }) };
  }),

  summary: maintenanceProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const result = await db.execute(sql`
      SELECT
        (SELECT count(*)::int FROM factory_maintenance_assets
          WHERE tenant_id=${ctx.tenantId} AND archived_at IS NULL AND status='ACTIVE') AS "activeAssets",
        (SELECT count(*)::int FROM factory_maintenance_plans
          WHERE tenant_id=${ctx.tenantId} AND is_active=true) AS "activePlans",
        (SELECT count(*)::int FROM factory_maintenance_work_orders
          WHERE tenant_id=${ctx.tenantId} AND status IN ('OPEN','IN_PROGRESS')) AS "openOrders",
        (SELECT count(*)::int FROM factory_maintenance_work_orders
          WHERE tenant_id=${ctx.tenantId} AND status IN ('OPEN','IN_PROGRESS')
            AND due_date IS NOT NULL AND due_date < current_date) AS "overdueOrders",
        (SELECT count(*)::int FROM factory_maintenance_plans
          WHERE tenant_id=${ctx.tenantId} AND is_active=true
            AND next_due_date <= current_date + 7) AS "dueSoon"
    `);
    return result.rows[0] as {
      activeAssets: number; activePlans: number; openOrders: number; overdueOrders: number; dueSoon: number;
    };
  }),

  listAssets: maintenanceProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const result = await db.execute(sql`
      SELECT a.id,a.asset_code AS "assetCode",a.name,a.category,a.manufacturer,a.model,
             a.serial_number AS "serialNumber",a.criticality,a.status,
             a.branch_id AS "branchId",b.name AS "siteName"
      FROM factory_maintenance_assets a
      JOIN branches b ON b.tenant_id=a.tenant_id AND b.id=a.branch_id
      WHERE a.tenant_id=${ctx.tenantId} AND a.archived_at IS NULL
      ORDER BY a.name,a.asset_code
    `);
    return result.rows;
  }),

  createAsset: maintenanceProcedure
    .input(z.object({
      branchId: z.number().int().positive(),
      assetCode: z.string().trim().min(1).max(64),
      name: z.string().trim().min(2).max(180),
      category: z.string().trim().max(100).optional(),
      manufacturer: z.string().trim().max(100).optional(),
      model: z.string().trim().max(100).optional(),
      serialNumber: z.string().trim().max(120).optional(),
      criticality: priority.default("MEDIUM"),
    }))
    .mutation(async ({ ctx, input }) => {
      requireManager(ctx.user);
      const db = await requireDb();
      const site = await db.execute(sql`
        SELECT id FROM branches
        WHERE tenant_id=${ctx.tenantId} AND id=${input.branchId} AND is_active=true
        LIMIT 1
      `);
      if (!site.rows.length) throw new TRPCError({ code: "NOT_FOUND", message: "موقع المصنع غير موجود" });
      const id = randomUUID();
      try {
        await db.execute(sql`
          INSERT INTO factory_maintenance_assets
            (id,tenant_id,branch_id,asset_code,name,category,manufacturer,model,
             serial_number,criticality,created_by)
          VALUES
            (${id}::uuid,${ctx.tenantId},${input.branchId},${input.assetCode},${input.name},
             ${input.category ?? null},${input.manufacturer ?? null},${input.model ?? null},
             ${input.serialNumber ?? null},${input.criticality},${ctx.user.id})
        `);
      } catch (error: any) {
        if (error?.code === "23505" || error?.cause?.code === "23505") {
          throw new TRPCError({ code: "CONFLICT", message: "رمز الأصل موجود مسبقاً داخل المؤسسة" });
        }
        throw error;
      }
      return { id };
    }),

  listPlans: maintenanceProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const result = await db.execute(sql`
      SELECT p.id,p.asset_id AS "assetId",a.asset_code AS "assetCode",a.name AS "assetName",
             p.name,p.frequency_days AS "frequencyDays",p.next_due_date AS "nextDueDate",
             p.instructions,p.is_active AS "isActive"
      FROM factory_maintenance_plans p
      JOIN factory_maintenance_assets a
        ON a.tenant_id=p.tenant_id AND a.id=p.asset_id AND a.archived_at IS NULL
      WHERE p.tenant_id=${ctx.tenantId}
      ORDER BY p.next_due_date,p.name
    `);
    return result.rows;
  }),

  createPlan: maintenanceProcedure
    .input(z.object({
      assetId: z.string().uuid(),
      name: z.string().trim().min(2).max(180),
      frequencyDays: z.number().int().min(1).max(3650),
      nextDueDate: z.string().date(),
      instructions: z.string().trim().max(4000).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      requireManager(ctx.user);
      const db = await requireDb();
      const asset = await db.execute(sql`
        SELECT id FROM factory_maintenance_assets
        WHERE tenant_id=${ctx.tenantId} AND id=${input.assetId}::uuid
          AND archived_at IS NULL AND status='ACTIVE'
        LIMIT 1
      `);
      if (!asset.rows.length) throw new TRPCError({ code: "NOT_FOUND", message: "أصل الصيانة غير موجود أو غير نشط" });
      const id = randomUUID();
      await db.execute(sql`
        INSERT INTO factory_maintenance_plans
          (id,tenant_id,asset_id,name,frequency_days,next_due_date,instructions,created_by)
        VALUES
          (${id}::uuid,${ctx.tenantId},${input.assetId}::uuid,${input.name},
           ${input.frequencyDays},${input.nextDueDate}::date,${input.instructions ?? null},${ctx.user.id})
      `);
      return { id };
    }),

  listWorkOrders: maintenanceProcedure
    .input(z.object({ limit: z.number().int().min(1).max(200).default(100) }).default({ limit: 100 }))
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const result = await db.execute(sql`
        SELECT w.id,w.asset_id AS "assetId",a.asset_code AS "assetCode",a.name AS "assetName",
               w.plan_id AS "planId",w.title,w.priority,w.status,w.due_date AS "dueDate",
               w.notes,w.started_at AS "startedAt",w.completed_at AS "completedAt",
               w.created_at AS "createdAt"
        FROM factory_maintenance_work_orders w
        JOIN factory_maintenance_assets a
          ON a.tenant_id=w.tenant_id AND a.id=w.asset_id
        WHERE w.tenant_id=${ctx.tenantId}
        ORDER BY
          CASE w.status WHEN 'OPEN' THEN 1 WHEN 'IN_PROGRESS' THEN 2 WHEN 'COMPLETED' THEN 3 ELSE 4 END,
          w.due_date NULLS LAST,w.created_at DESC
        LIMIT ${input.limit}
      `);
      return result.rows;
    }),

  generateDue: maintenanceProcedure.mutation(async ({ ctx }) => {
    requireManager(ctx.user);
    const db = await requireDb();
    const result = await db.execute(sql`
      INSERT INTO factory_maintenance_work_orders
        (id,tenant_id,asset_id,plan_id,title,priority,status,due_date,notes,created_by)
      SELECT
        gen_random_uuid(),p.tenant_id,p.asset_id,p.id,
        'صيانة وقائية: ' || p.name,
        a.criticality,'OPEN',p.next_due_date,p.instructions,${ctx.user.id}
      FROM factory_maintenance_plans p
      JOIN factory_maintenance_assets a
        ON a.tenant_id=p.tenant_id AND a.id=p.asset_id
      WHERE p.tenant_id=${ctx.tenantId}
        AND p.is_active=true
        AND p.next_due_date <= current_date
        AND a.archived_at IS NULL
        AND a.status='ACTIVE'
        AND NOT EXISTS (
          SELECT 1 FROM factory_maintenance_work_orders w
          WHERE w.tenant_id=p.tenant_id AND w.plan_id=p.id
            AND w.status IN ('OPEN','IN_PROGRESS')
        )
      ON CONFLICT DO NOTHING
      RETURNING id
    `);
    return { created: result.rows.length };
  }),

  createWorkOrder: maintenanceProcedure
    .input(z.object({
      assetId: z.string().uuid(),
      title: z.string().trim().min(2).max(220),
      priority: priority.default("MEDIUM"),
      dueDate: z.string().date().optional(),
      notes: z.string().trim().max(4000).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      requireManager(ctx.user);
      const db = await requireDb();
      const asset = await db.execute(sql`
        SELECT id FROM factory_maintenance_assets
        WHERE tenant_id=${ctx.tenantId} AND id=${input.assetId}::uuid
          AND archived_at IS NULL
        LIMIT 1
      `);
      if (!asset.rows.length) throw new TRPCError({ code: "NOT_FOUND", message: "أصل الصيانة غير موجود" });
      const id = randomUUID();
      await db.execute(sql`
        INSERT INTO factory_maintenance_work_orders
          (id,tenant_id,asset_id,title,priority,status,due_date,notes,created_by)
        VALUES
          (${id}::uuid,${ctx.tenantId},${input.assetId}::uuid,${input.title},
           ${input.priority},'OPEN',${input.dueDate ?? null}::date,${input.notes ?? null},${ctx.user.id})
      `);
      return { id };
    }),

  startWorkOrder: maintenanceProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      requireManager(ctx.user);
      const db = await requireDb();
      const result = await db.execute(sql`
        UPDATE factory_maintenance_work_orders
        SET status='IN_PROGRESS',started_at=coalesce(started_at,now()),updated_at=now()
        WHERE tenant_id=${ctx.tenantId} AND id=${input.id}::uuid AND status='OPEN'
        RETURNING id
      `);
      if (!result.rows.length) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "أمر الصيانة غير قابل للبدء" });
      return { success: true };
    }),

  completeWorkOrder: maintenanceProcedure
    .input(z.object({ id: z.string().uuid(), note: z.string().trim().max(4000).optional() }))
    .mutation(async ({ ctx, input }) => {
      requireManager(ctx.user);
      const db = await requireDb();
      return db.transaction(async tx => {
        const result = await tx.execute(sql`
          UPDATE factory_maintenance_work_orders
          SET status='COMPLETED',completed_at=now(),updated_at=now(),
              notes=CASE WHEN ${input.note ?? null}::text IS NULL THEN notes ELSE ${input.note ?? null} END
          WHERE tenant_id=${ctx.tenantId} AND id=${input.id}::uuid
            AND status IN ('OPEN','IN_PROGRESS')
          RETURNING plan_id
        `);
        const row = result.rows[0] as { plan_id: string | null } | undefined;
        if (!row) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "أمر الصيانة غير قابل للإكمال" });
        if (row.plan_id) {
          await tx.execute(sql`
            UPDATE factory_maintenance_plans
            SET next_due_date=greatest(next_due_date,current_date)+frequency_days,
                updated_at=now()
            WHERE tenant_id=${ctx.tenantId} AND id=${row.plan_id}::uuid
          `);
        }
        return { success: true };
      });
    }),
});
