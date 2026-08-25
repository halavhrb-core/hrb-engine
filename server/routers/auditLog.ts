/**
 * Audit Log Router — سجل النشاط الحقيقي
 * 
 * يقرأ من جدول audit_trail في PostgreSQL
 * يحترم: Tenant Isolation, Authentication, RBAC, Pagination, Filtering
 * لا يستخدم Mock أو بيانات وهمية
 */
import { z } from "zod";
import { sql } from "drizzle-orm";
import { admittedEnterpriseProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { requireDb } from "./_pagination";

const auditProcedure = admittedEnterpriseProcedure("admin", "admin");

// Helper to run raw SQL with tenant scoping
async function tenantQuery<T = Record<string, unknown>>(
  query: ReturnType<typeof sql>
): Promise<T[]> {
  const db = requireDb(await getDb());
  const result = await db.execute(query);
  return result.rows as T[];
}

export const auditLogRouter = router({
  /**
   * قراءة سجل النشاط مع فلترة وصفحات
   * يتطلب مصادقة — يعرض فقط سجلات المستأجر الحالي
   */
  list: auditProcedure
    .input(
      z.object({
        page: z.number().min(1).default(1),
        limit: z.number().min(1).max(100).default(20),
        action: z.string().optional(),
        entityType: z.string().optional(),
        actorId: z.string().optional(),
        dateFrom: z.string().optional(),
        dateTo: z.string().optional(),
      }).optional()
    )
    .query(async ({ ctx, input }) => {
      const params = input ?? { page: 1, limit: 20 };
      const { page, limit, action, entityType, actorId, dateFrom, dateTo } = params;
      const offset = (page - 1) * limit;

      const data = await tenantQuery<{
        id: number;
        tenant_id: string;
        actor_id: string | null;
        action: string;
        entity_type: string | null;
        entity_id: string | null;
        old_value: any;
        new_value: any;
        ip_address: string | null;
        correlation_id: string | null;
        created_at: string;
      }>(sql`
        SELECT id, tenant_id, actor_id, action, entity_type, entity_id,
               old_value, new_value, ip_address, correlation_id, created_at
        FROM audit_trail
        WHERE tenant_id = ${ctx.tenantId}
          AND (${action ?? null}::text IS NULL OR action = ${action ?? null})
          AND (${entityType ?? null}::text IS NULL OR entity_type = ${entityType ?? null})
          AND (${actorId ?? null}::text IS NULL OR actor_id = ${actorId ?? null})
          AND (${dateFrom ?? null}::timestamptz IS NULL OR created_at >= ${dateFrom ?? null}::timestamptz)
          AND (${dateTo ?? null}::timestamptz IS NULL OR created_at <= ${dateTo ?? null}::timestamptz)
        ORDER BY created_at DESC
        LIMIT ${limit} OFFSET ${offset}
      `);

      const countResult = await tenantQuery<{ total: number }>(
        sql`SELECT COUNT(*)::int as total
            FROM audit_trail
            WHERE tenant_id = ${ctx.tenantId}
              AND (${action ?? null}::text IS NULL OR action = ${action ?? null})
              AND (${entityType ?? null}::text IS NULL OR entity_type = ${entityType ?? null})
              AND (${actorId ?? null}::text IS NULL OR actor_id = ${actorId ?? null})
              AND (${dateFrom ?? null}::timestamptz IS NULL OR created_at >= ${dateFrom ?? null}::timestamptz)
              AND (${dateTo ?? null}::timestamptz IS NULL OR created_at <= ${dateTo ?? null}::timestamptz)`
      );
      const total = countResult[0]?.total || 0;

      return {
        data: data.map(row => ({
          id: row.id,
          actorId: row.actor_id,
          action: row.action,
          entityType: row.entity_type,
          entityId: row.entity_id,
          oldValue: row.old_value,
          newValue: row.new_value,
          ipAddress: row.ip_address,
          correlationId: row.correlation_id,
          createdAt: row.created_at,
        })),
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      };
    }),

  /**
   * الحصول على الإحصائيات العامة لسجل النشاط
   */
  stats: auditProcedure.query(async ({ ctx }) => {
    const result = await tenantQuery<{
      total: number;
      today: number;
      actions: string;
    }>(sql`
      SELECT
        (SELECT COUNT(*)::int FROM audit_trail WHERE tenant_id = ${ctx.tenantId}) as total,
        (SELECT COUNT(*)::int FROM audit_trail WHERE tenant_id = ${ctx.tenantId} AND created_at >= CURRENT_DATE) as today,
        (SELECT COALESCE(json_agg(DISTINCT action), '[]')::text FROM audit_trail WHERE tenant_id = ${ctx.tenantId}) as actions
    `);

    const row = result[0];
    return {
      total: row?.total || 0,
      today: row?.today || 0,
      distinctActions: row?.actions ? JSON.parse(row.actions) : [],
    };
  }),

  /**
   * كتابة سجل نشاط جديد (للاستخدام الداخلي من الخدمات الأخرى)
   */
  write: auditProcedure
    .input(
      z.object({
        action: z.string().min(1).max(128),
        entityType: z.string().max(64).optional(),
        entityId: z.string().max(128).optional(),
        oldValue: z.any().optional(),
        newValue: z.any().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const actorId = ctx.user?.id?.toString() || ctx.user?.email || "unknown";

      const db = requireDb(await getDb());
      await db.execute(sql`
        INSERT INTO audit_trail (tenant_id, actor_id, action, entity_type, entity_id, old_value, new_value, created_at)
        VALUES (${ctx.tenantId}, ${actorId}, ${input.action}, ${input.entityType || null}, ${input.entityId || null}, ${input.oldValue ? JSON.stringify(input.oldValue) : null}::jsonb, ${input.newValue ? JSON.stringify(input.newValue) : null}::jsonb, NOW())
      `);
      return { success: true };
    }),
});
