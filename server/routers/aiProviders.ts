import { sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { probeAiProviderConnection } from "../_core/aiProviderConnectionProbe";
import { decryptSecret, encryptSecret } from "../_core/secretCrypto";
import { resolveTenantId } from "../_core/tenant";
import { platformOwnerProcedure, router } from "../_core/trpc";
import { getDb } from "../db";

type ConnectionStatus =
  | "NOT_CONFIGURED"
  | "TESTING"
  | "ACTIVE"
  | "DEGRADED"
  | "RATE_LIMITED"
  | "AUTH_FAILED"
  | "DISABLED";
type PricingMode = "token" | "request" | "minute";
type AIProviderListRow = {
  id: number;
  name: string;
  provider_type: string;
  display_name: string;
  model_name: string | null;
  is_active: boolean;
  is_default: boolean;
  last_test_status: string;
  last_test_message: string;
  last_tested_at: Date | string | null;
  total_requests: number | string;
  monthly_budget_sar: number | string;
  monthly_spent_sar: number | string;
  cost_per_1k_tokens: number | string;
  pricing_mode: PricingMode;
  cost_per_request_sar: number | string;
  cost_per_minute_sar: number | string;
  input_cost_per_1m_tokens_sar: number | string;
  output_cost_per_1m_tokens_sar: number | string;
  max_tokens: number;
  temperature: number | string;
  api_key_hint: string | null;
  connection_status: ConnectionStatus;
};

const pricingFields = {
  pricing_mode: z.enum(["token", "request", "minute"]),
  cost_per_1k_tokens: z.number().min(0),
  cost_per_request_sar: z.number().min(0),
  cost_per_minute_sar: z.number().min(0),
  input_cost_per_1m_tokens_sar: z.number().min(0),
  output_cost_per_1m_tokens_sar: z.number().min(0),
};

async function q<T = Record<string, unknown>>(statement: SQL): Promise<T[]> {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  const result = await db.execute(statement);
  return result.rows as T[];
}

async function exec(statement: SQL): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  await db.execute(statement);
}

async function audit(
  tenantId: string,
  actorId: string,
  action: string,
  entityId: string,
  value?: unknown,
) {
  await exec(sql`INSERT INTO audit_trail
    (tenant_id, actor_id, action, entity_type, entity_id, new_value)
    VALUES (${tenantId}, ${actorId}, ${action}, 'ai_provider', ${entityId}, ${value ? JSON.stringify(value) : null}::jsonb)`);
}

export const aiProvidersRouter = router({
  list: platformOwnerProcedure.query(async ({ ctx }) => {
    const tenantId = resolveTenantId(ctx.user);
    return q<AIProviderListRow>(sql`SELECT id, name, provider_type,
      COALESCE(display_name, name) AS display_name, model_name, is_active, is_default,
      COALESCE(last_test_status, 'untested') AS last_test_status,
      COALESCE(last_test_message, '') AS last_test_message,
      last_tested_at, total_requests,
      monthly_budget_sar, monthly_spent_sar, cost_per_1k_tokens,
      COALESCE(pricing_mode, 'token') AS pricing_mode,
      COALESCE(cost_per_request_sar, 0) AS cost_per_request_sar,
      COALESCE(cost_per_minute_sar, 0) AS cost_per_minute_sar,
      COALESCE(input_cost_per_1m_tokens_sar, 0) AS input_cost_per_1m_tokens_sar,
      COALESCE(output_cost_per_1m_tokens_sar, 0) AS output_cost_per_1m_tokens_sar,
      max_tokens, temperature, api_key_hint,
      COALESCE(connection_status, 'NOT_CONFIGURED') AS connection_status
      FROM ai_providers
      WHERE tenant_id = ${tenantId}
      ORDER BY is_default DESC, is_active DESC, id ASC`);
  }),

  create: platformOwnerProcedure
    .input(
      z.object({
        name: z.string().min(2).max(100),
        provider_type: z.enum([
          "openai",
          "gemini",
          "claude",
          "deepseek",
          "manus",
          "codex",
          "custom",
        ]),
        display_name: z.string().min(2).max(200),
        api_endpoint: z.string().url().optional().or(z.literal("")),
        model_name: z.string().max(128).optional(),
        max_tokens: z.number().int().min(256).max(128000).default(4096),
        temperature: z.number().min(0).max(2).default(0.7),
        pricing_mode: pricingFields.pricing_mode.default("token"),
        cost_per_1k_tokens: pricingFields.cost_per_1k_tokens.default(0),
        cost_per_request_sar: pricingFields.cost_per_request_sar.default(0),
        cost_per_minute_sar: pricingFields.cost_per_minute_sar.default(0),
        input_cost_per_1m_tokens_sar:
          pricingFields.input_cost_per_1m_tokens_sar.default(0),
        output_cost_per_1m_tokens_sar:
          pricingFields.output_cost_per_1m_tokens_sar.default(0),
        monthly_budget_sar: z.number().min(0).default(0),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);
      const rows = await q<{ id: number }>(sql`INSERT INTO ai_providers
        (tenant_id, name, provider_type, display_name, api_endpoint, model_name,
         max_tokens, temperature, pricing_mode, cost_per_1k_tokens,
         cost_per_request_sar, cost_per_minute_sar,
         input_cost_per_1m_tokens_sar, output_cost_per_1m_tokens_sar,
         monthly_budget_sar, connection_status, is_active)
        VALUES (${tenantId}, ${input.name}, ${input.provider_type}, ${input.display_name},
          ${input.api_endpoint || null}, ${input.model_name || null}, ${input.max_tokens},
          ${input.temperature}, ${input.pricing_mode}, ${input.cost_per_1k_tokens},
          ${input.cost_per_request_sar}, ${input.cost_per_minute_sar},
          ${input.input_cost_per_1m_tokens_sar}, ${input.output_cost_per_1m_tokens_sar},
          ${input.monthly_budget_sar}, 'NOT_CONFIGURED', false)
        RETURNING id`);
      const id = rows[0]?.id;
      if (!id) throw new Error("Provider insert failed");
      await audit(
        tenantId,
        ctx.user.openId,
        "AI_PROVIDER_CREATED",
        String(id),
        { providerType: input.provider_type, pricingMode: input.pricing_mode },
      );
      return { id, success: true, status: "NOT_CONFIGURED" as const };
    }),

  update: platformOwnerProcedure
    .input(
      z.object({
        id: z.number().int().positive(),
        display_name: z.string().min(2).max(200).optional(),
        model_name: z.string().max(128).optional(),
        api_endpoint: z.string().url().optional().or(z.literal("")),
        is_active: z.boolean().optional(),
        is_default: z.boolean().optional(),
        max_tokens: z.number().int().min(256).max(128000).optional(),
        temperature: z.number().min(0).max(2).optional(),
        pricing_mode: pricingFields.pricing_mode.optional(),
        cost_per_1k_tokens: pricingFields.cost_per_1k_tokens.optional(),
        cost_per_request_sar: pricingFields.cost_per_request_sar.optional(),
        cost_per_minute_sar: pricingFields.cost_per_minute_sar.optional(),
        input_cost_per_1m_tokens_sar:
          pricingFields.input_cost_per_1m_tokens_sar.optional(),
        output_cost_per_1m_tokens_sar:
          pricingFields.output_cost_per_1m_tokens_sar.optional(),
        monthly_budget_sar: z.number().min(0).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);
      const { id, ...fields } = input;
      const assignments: SQL[] = [];
      if (fields.display_name !== undefined)
        assignments.push(sql`display_name = ${fields.display_name}`);
      if (fields.model_name !== undefined)
        assignments.push(sql`model_name = ${fields.model_name || null}`);
      if (fields.api_endpoint !== undefined)
        assignments.push(sql`api_endpoint = ${fields.api_endpoint || null}`);
      if (fields.is_active !== undefined)
        assignments.push(sql`is_active = ${fields.is_active}`);
      if (fields.is_default !== undefined) {
        if (fields.is_default)
          await exec(sql`UPDATE ai_providers SET is_default = false
            WHERE tenant_id = ${tenantId} AND id <> ${id}
              AND EXISTS (
                SELECT 1 FROM ai_providers target
                WHERE target.id = ${id} AND target.tenant_id = ${tenantId}
              )`);
        assignments.push(sql`is_default = ${fields.is_default}`);
      }
      if (fields.max_tokens !== undefined)
        assignments.push(sql`max_tokens = ${fields.max_tokens}`);
      if (fields.temperature !== undefined)
        assignments.push(sql`temperature = ${fields.temperature}`);
      if (fields.pricing_mode !== undefined)
        assignments.push(sql`pricing_mode = ${fields.pricing_mode}`);
      if (fields.cost_per_1k_tokens !== undefined)
        assignments.push(sql`cost_per_1k_tokens = ${fields.cost_per_1k_tokens}`);
      if (fields.cost_per_request_sar !== undefined)
        assignments.push(sql`cost_per_request_sar = ${fields.cost_per_request_sar}`);
      if (fields.cost_per_minute_sar !== undefined)
        assignments.push(sql`cost_per_minute_sar = ${fields.cost_per_minute_sar}`);
      if (fields.input_cost_per_1m_tokens_sar !== undefined)
        assignments.push(
          sql`input_cost_per_1m_tokens_sar = ${fields.input_cost_per_1m_tokens_sar}`,
        );
      if (fields.output_cost_per_1m_tokens_sar !== undefined)
        assignments.push(
          sql`output_cost_per_1m_tokens_sar = ${fields.output_cost_per_1m_tokens_sar}`,
        );
      if (fields.monthly_budget_sar !== undefined)
        assignments.push(sql`monthly_budget_sar = ${fields.monthly_budget_sar}`);
      if (assignments.length) {
        await exec(sql`UPDATE ai_providers SET ${sql.join(assignments, sql`, `)}, updated_at = NOW()
          WHERE id = ${id} AND tenant_id = ${tenantId}`);
        await audit(
          tenantId,
          ctx.user.openId,
          "AI_PROVIDER_UPDATED",
          String(id),
          Object.keys(fields),
        );
      }
      return { success: true };
    }),

  saveApiKey: platformOwnerProcedure
    .input(
      z
        .object({
          provider_id: z.number().int().positive(),
          api_key: z.string().min(8).max(2000).optional(),
          key_hint: z.string().min(4).max(16).optional(),
        })
        .refine(
          (value) => Boolean(value.api_key || value.key_hint),
          "API key is required",
        ),
    )
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);
      if (!input.api_key) {
        await exec(sql`UPDATE ai_providers SET connection_status = 'NOT_CONFIGURED',
          last_test_status = 'failed', last_test_message = 'لم يتم استلام مفتاح API فعلي'
          WHERE id = ${input.provider_id} AND tenant_id = ${tenantId}`);
        return {
          success: false,
          status: "NOT_CONFIGURED" as const,
          message: "أدخل مفتاح API الفعلي؛ لا يتم اعتماد التلميح وحده",
        };
      }

      let encrypted: string;
      try {
        encrypted = encryptSecret(input.api_key);
      } catch {
        await exec(sql`UPDATE ai_providers SET connection_status = 'NOT_CONFIGURED',
          last_test_status = 'failed', last_test_message = 'مفتاح تشفير الأسرار غير مهيأ على الخادم'
          WHERE id = ${input.provider_id} AND tenant_id = ${tenantId}`);
        return {
          success: false,
          status: "NOT_CONFIGURED" as const,
          message: "يلزم تهيئة HRB_SECRET_ENCRYPTION_KEY على الخادم",
        };
      }
      const hint = input.api_key.slice(-4);
      await exec(sql`UPDATE ai_providers SET api_key_encrypted = ${encrypted}, api_key_hint = ${hint},
        connection_status = 'NOT_CONFIGURED', last_test_status = null,
        last_test_message = 'تم حفظ المفتاح مشفراً؛ يلزم اختبار اتصال حقيقي', updated_at = NOW()
        WHERE id = ${input.provider_id} AND tenant_id = ${tenantId}`);
      await audit(
        tenantId,
        ctx.user.openId,
        "AI_PROVIDER_KEY_STORED",
        String(input.provider_id),
        { hint },
      );
      return {
        success: true,
        status: "NOT_CONFIGURED" as const,
        hint,
        message: "تم حفظ المفتاح مشفراً",
      };
    }),

  testConnection: platformOwnerProcedure
    .input(z.object({ providerId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);
      const rows = await q<{
        provider_type: string;
        api_endpoint: string | null;
        api_key_encrypted: string | null;
      }>(sql`SELECT provider_type, api_endpoint, api_key_encrypted
        FROM ai_providers WHERE id = ${input.providerId} AND tenant_id = ${tenantId}`);
      const provider = rows[0];
      if (!provider) {
        return {
          success: false,
          status: "NOT_CONFIGURED" as const,
          message: "المزود غير موجود",
        };
      }

      let result: {
        success: boolean;
        status: ConnectionStatus;
        message: string;
      };
      if (!provider.api_key_encrypted) {
        result = {
          success: false,
          status: "NOT_CONFIGURED",
          message: "يلزم حفظ مفتاح API فعلي قبل الفحص",
        };
      } else {
        try {
          const apiKey = decryptSecret(provider.api_key_encrypted).trim();
          result = apiKey
            ? await probeAiProviderConnection({
                providerType: provider.provider_type,
                configuredEndpoint: provider.api_endpoint,
                apiKey,
              })
            : {
                success: false,
                status: "AUTH_FAILED",
                message: "المفتاح المحفوظ فارغ بعد فك التشفير",
              };
        } catch {
          result = {
            success: false,
            status: "AUTH_FAILED",
            message:
              "تعذر فك تشفير المفتاح؛ تحقق من HRB_SECRET_ENCRYPTION_KEY دون إعادة كشف المفتاح",
          };
        }
      }

      await exec(sql`UPDATE ai_providers SET connection_status = ${result.status},
        last_test_status = ${result.success ? "success" : "failed"},
        last_test_message = ${result.message}, last_tested_at = NOW(), updated_at = NOW()
        WHERE id = ${input.providerId} AND tenant_id = ${tenantId}`);
      await audit(
        tenantId,
        ctx.user.openId,
        "AI_PROVIDER_CONNECTION_CHECKED",
        String(input.providerId),
        { status: result.status, success: result.success },
      );
      return result;
    }),

  usageStats: platformOwnerProcedure.query(async ({ ctx }) => {
    const tenantId = resolveTenantId(ctx.user);
    return q(sql`SELECT provider_id, COUNT(*)::int AS total,
      COALESCE(SUM(total_tokens), 0)::bigint AS tokens,
      COALESCE(SUM(cost_sar), 0) AS cost,
      COALESCE(SUM(CASE WHEN billing_unit = 'request' THEN billable_quantity ELSE 0 END), 0) AS billed_requests,
      COALESCE(SUM(CASE WHEN billing_unit = 'minute' THEN billable_quantity ELSE 0 END), 0) AS billed_minutes
      FROM ai_usage_log
      WHERE tenant_id = ${tenantId} AND created_at >= NOW() - INTERVAL '30 days'
      GROUP BY provider_id`);
  }),

  delete: platformOwnerProcedure
    .input(z.object({ id: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);
      await exec(sql`UPDATE ai_providers SET is_active = false, is_default = false,
        connection_status = 'DISABLED', updated_at = NOW()
        WHERE id = ${input.id} AND tenant_id = ${tenantId}`);
      await audit(
        tenantId,
        ctx.user.openId,
        "AI_PROVIDER_DISABLED",
        String(input.id),
      );
      return { success: true, status: "DISABLED" as const };
    }),
});
