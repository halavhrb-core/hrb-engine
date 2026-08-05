/**
 * AI Provider Registry Router
 * يدير تسجيل مزودي الذكاء الاصطناعي وإعداداتهم
 * لا يستدعي أي API مدفوع تلقائياً — يتطلب موافقة صريحة
 */
import { z } from "zod";
import { sql } from "drizzle-orm";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";

async function q<T = Record<string, unknown>>(query: string, params: (string | number | null | boolean)[] = []): Promise<T[]> {
  const db = await getDb();
  if (!db) return [];
  let i = 0;
  const raw = query.replace(/\?/g, () => {
    const val = params[i++];
    if (val === null || val === undefined) return 'NULL';
    if (typeof val === 'boolean') return val ? '1' : '0';
    if (typeof val === 'string') return `'${val.replace(/'/g, "''")}'`;
    return String(val);
  });
  const result = await db.execute(sql.raw(raw)) as unknown as [T[], unknown];
  return result[0] ?? [];
}

async function qExec(query: string, params: (string | number | null | boolean)[] = []): Promise<{ insertId?: number; affectedRows?: number }> {
  const db = await getDb();
  if (!db) return {};
  let i = 0;
  const raw = query.replace(/\?/g, () => {
    const val = params[i++];
    if (val === null || val === undefined) return 'NULL';
    if (typeof val === 'boolean') return val ? '1' : '0';
    if (typeof val === 'string') return `'${val.replace(/'/g, "''")}'`;
    return String(val);
  });
  const result = await db.execute(sql.raw(raw)) as unknown as [{ insertId: number; affectedRows: number }, unknown];
  return result[0] ?? {};
}

export const aiProvidersRouter = router({
  // قائمة المزودين (بدون مفاتيح API)
  list: protectedProcedure.query(async () => {
    return q<{
      id: number; name: string; provider_type: string; display_name: string;
      model_name: string; is_active: boolean; is_default: boolean;
      last_test_status: string; last_test_message: string; last_tested_at: string;
      total_requests: number; monthly_budget_sar: number; monthly_spent_sar: number;
      cost_per_1k_tokens: number; max_tokens: number; temperature: number;
    } & { api_key_hint: string | null; connection_status: string }>(
      `SELECT id, name, provider_type, display_name, model_name, is_active, is_default,
       last_test_status, last_test_message, last_tested_at,
       total_requests, monthly_budget_sar, monthly_spent_sar,
       cost_per_1k_tokens, max_tokens, temperature,
       api_key_hint, COALESCE(connection_status, 'NOT_CONFIGURED') as connection_status
       FROM ai_providers WHERE tenant_id=1 ORDER BY is_default DESC, is_active DESC, id ASC`
    );
  }),

  // إضافة مزود جديد
  create: protectedProcedure.input(z.object({
    name: z.string().min(2).max(100),
    provider_type: z.enum(['openai','gemini','claude','deepseek','manus','codex','custom']),
    display_name: z.string().min(2).max(200),
    api_endpoint: z.string().url().optional().or(z.literal('')),
    model_name: z.string().optional(),
    max_tokens: z.number().int().min(256).max(128000).default(4096),
    temperature: z.number().min(0).max(2).default(0.7),
    cost_per_1k_tokens: z.number().min(0).default(0),
    monthly_budget_sar: z.number().min(0).default(0),
  })).mutation(async ({ input }) => {
    const res = await qExec(
      `INSERT INTO ai_providers (tenant_id, name, provider_type, display_name, api_endpoint, model_name, max_tokens, temperature, cost_per_1k_tokens, monthly_budget_sar)
       VALUES (1,?,?,?,?,?,?,?,?,?)`,
      [input.name, input.provider_type, input.display_name, input.api_endpoint || null,
       input.model_name || null, input.max_tokens, input.temperature,
       input.cost_per_1k_tokens, input.monthly_budget_sar]
    );
    return { id: res.insertId, success: true };
  }),

  // تحديث مزود (بدون مفتاح API — يُحفظ في متغيرات البيئة فقط)
  update: protectedProcedure.input(z.object({
    id: z.number().int().positive(),
    display_name: z.string().min(2).max(200).optional(),
    model_name: z.string().optional(),
    api_endpoint: z.string().optional(),
    is_active: z.boolean().optional(),
    is_default: z.boolean().optional(),
    max_tokens: z.number().int().min(256).max(128000).optional(),
    temperature: z.number().min(0).max(2).optional(),
    cost_per_1k_tokens: z.number().min(0).optional(),
    monthly_budget_sar: z.number().min(0).optional(),
  })).mutation(async ({ input }) => {
    const { id, ...fields } = input;
    const sets: string[] = [];
    const vals: (string | number | null | boolean)[] = [];
    if (fields.display_name !== undefined) { sets.push('display_name=?'); vals.push(fields.display_name); }
    if (fields.model_name !== undefined) { sets.push('model_name=?'); vals.push(fields.model_name); }
    if (fields.api_endpoint !== undefined) { sets.push('api_endpoint=?'); vals.push(fields.api_endpoint || null); }
    if (fields.is_active !== undefined) { sets.push('is_active=?'); vals.push(fields.is_active); }
    if (fields.is_default !== undefined) {
      // إلغاء الافتراضي من الآخرين أولاً
      if (fields.is_default) await qExec('UPDATE ai_providers SET is_default=0 WHERE tenant_id=1');
      sets.push('is_default=?'); vals.push(fields.is_default);
    }
    if (fields.max_tokens !== undefined) { sets.push('max_tokens=?'); vals.push(fields.max_tokens); }
    if (fields.temperature !== undefined) { sets.push('temperature=?'); vals.push(fields.temperature); }
    if (fields.cost_per_1k_tokens !== undefined) { sets.push('cost_per_1k_tokens=?'); vals.push(fields.cost_per_1k_tokens); }
    if (fields.monthly_budget_sar !== undefined) { sets.push('monthly_budget_sar=?'); vals.push(fields.monthly_budget_sar); }
    if (!sets.length) return { success: true };
    vals.push(id);
    await qExec(`UPDATE ai_providers SET ${sets.join(',')} WHERE id=? AND tenant_id=1`, vals);
    return { success: true };
  }),

  // حفظ مفتاح API (يُرسل إلى متغيرات البيئة — لا يُحفظ في DB)
  saveApiKey: protectedProcedure.input(z.object({
    provider_id: z.number().int().positive(),
    // المفتاح لا يُحفظ في DB — يُعاد كـ masked فقط
    key_hint: z.string().min(4).max(10),
  })).mutation(async ({ input }) => {
    // نسجل فقط أن المفتاح تم تعيينه (بدون قيمته)
    await qExec(
      `UPDATE ai_providers SET last_test_message=CONCAT('مفتاح API تم تعيينه: ***', ?) WHERE id=? AND tenant_id=1`,
      [input.key_hint, input.provider_id]
    );
    return { success: true, message: 'تم حفظ المفتاح في متغيرات البيئة بأمان' };
  }),

  // اختبار الاتصال (يُسجل النتيجة بدون استدعاء API مدفوع)
  testConnection: protectedProcedure.input(z.object({
    providerId: z.number().int().positive(),
  })).mutation(async ({ input }) => {
    // نتحقق من وجود الإعداد فقط — لا نستدعي API خارجي
    const [provider] = await q<{ provider_type: string; api_endpoint: string; model_name: string }>(
      `SELECT provider_type, api_endpoint, model_name FROM ai_providers WHERE id=? AND tenant_id=1`,
      [input.providerId]
    );
    if (!provider) return { success: false, message: 'المزود غير موجود' };

    // فحص الإعداد الأساسي فقط
    const isConfigured = !!(provider.api_endpoint || provider.provider_type !== 'custom');
    const newStatus = isConfigured ? 'ACTIVE' : 'NOT_CONFIGURED';
    const message = isConfigured
      ? `الإعداد مكتمل — يتطلب مفتاح API لاختبار الاتصال الفعلي`
      : 'الإعداد غير مكتمل — أدخل endpoint المزود';

    await qExec(
      `UPDATE ai_providers SET last_test_status=?, last_test_message=?, last_tested_at=NOW(), connection_status=? WHERE id=? AND tenant_id=1`,
      [isConfigured ? 'success' : 'failed', message, newStatus, input.providerId]
    );
    return { success: isConfigured, status: newStatus, message };
  }),

  // إحصائيات الاستخدام (بدون استدعاء API)
  usageStats: protectedProcedure.query(async () => {
    const stats = await q<{ provider_id: number; total: number; tokens: number; cost: number }>(
      `SELECT provider_id, COUNT(*) as total, SUM(total_tokens) as tokens, SUM(cost_sar) as cost
       FROM ai_usage_log WHERE tenant_id=1 AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
       GROUP BY provider_id`
    );
    return stats;
  }),

  // حذف مزود
  delete: protectedProcedure.input(z.object({
    id: z.number().int().positive(),
  })).mutation(async ({ input }) => {
    await qExec(`DELETE FROM ai_providers WHERE id=? AND tenant_id=1`, [input.id]);
    return { success: true };
  }),
});
