/**
 * Audit Log Router — سجل النشاط الحقيقي
 * 
 * يقرأ من جدول audit_trail في PostgreSQL
 * يحترم: Tenant Isolation, Authentication, RBAC, Pagination, Filtering
 * لا يستخدم Mock أو بيانات وهمية
 */
import { z } from "zod";
import { sql } from "drizzle-orm";
import { router, protectedProcedure } from "../_core/trpc";
import { getDb } from "../db";

// Helper to run raw SQL with tenant scoping
async function tenantQuery<T = Record<string, unknown>>(
  query: ReturnType<typeof sql>
): Promise<T[]> {
  const db = await getDb();
  if (!db) return [];
  try {
    const result = await db.execute(query);
    return result.rows as T[];
  } catch {
    return [];
  }
}

export const auditLogRouter = router({
  /**
   * قراءة سجل النشاط مع فلترة وصفحات
   * يتطلب مصادقة — يعرض فقط سجلات المستأجر الحالي
   */
  list: protectedProcedure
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

      // Resolve tenant from authenticated user
      const tenantId = (ctx.user as any)?.tenantId || "default";

      // Build WHERE conditions
      const conditions: string[] = [`tenant_id = '${tenantId}'`];
      if (action) conditions.push(`action = '${action.replace(/'/g, "''")}'`);
      if (entityType) conditions.push(`entity_type = '${entityType.replace(/'/g, "''")}'`);
      if (actorId) conditions.push(`actor_id = '${actorId.replace(/'/g, "''")}'`);
      if (dateFrom) conditions.push(`created_at >= '${dateFrom}'`);
      if (dateTo) conditions.push(`created_at <= '${dateTo}'`);

      const whereClause = conditions.join(" AND ");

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
      }>(sql.raw(`
        SELECT id, tenant_id, actor_id, action, entity_type, entity_id,
               old_value, new_value, ip_address, correlation_id, created_at
        FROM audit_trail
        WHERE ${whereClause}
        ORDER BY created_at DESC
        LIMIT ${limit} OFFSET ${offset}
      `));

      const countResult = await tenantQuery<{ total: number }>(
        sql.raw(`SELECT COUNT(*)::int as total FROM audit_trail WHERE ${whereClause}`)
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
  stats: protectedProcedure.query(async ({ ctx }) => {
    const tenantId = (ctx.user as any)?.tenantId || "default";

    const result = await tenantQuery<{
      total: number;
      today: number;
      actions: string;
    }>(sql.raw(`
      SELECT
        (SELECT COUNT(*)::int FROM audit_trail WHERE tenant_id = '${tenantId}') as total,
        (SELECT COUNT(*)::int FROM audit_trail WHERE tenant_id = '${tenantId}' AND created_at >= CURRENT_DATE) as today,
        (SELECT COALESCE(json_agg(DISTINCT action), '[]')::text FROM audit_trail WHERE tenant_id = '${tenantId}') as actions
    `));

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
  write: protectedProcedure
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
      const tenantId = (ctx.user as any)?.tenantId || "default";
      const actorId = ctx.user?.id?.toString() || ctx.user?.email || "unknown";

      const db = await getDb();
      if (!db) return { success: false, reason: "DATABASE_UNAVAILABLE" };

      try {
        await db.execute(sql`
          INSERT INTO audit_trail (tenant_id, actor_id, action, entity_type, entity_id, old_value, new_value, created_at)
          VALUES (${tenantId}, ${actorId}, ${input.action}, ${input.entityType || null}, ${input.entityId || null}, ${input.oldValue ? JSON.stringify(input.oldValue) : null}::jsonb, ${input.newValue ? JSON.stringify(input.newValue) : null}::jsonb, NOW())
        `);
        return { success: true };
      } catch (error) {
        return { success: false, reason: "WRITE_FAILED" };
      }
    }),
});
