import { compileApp } from "../../autonomy/builders/generate.mjs";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { aiErrorToArabic, getProviderState, hrbChatCompletion } from "../_core/aiProviderAdapter";
import { resolveTenantId } from "../_core/tenant";
import { platformOwnerProcedure, router } from "../_core/trpc";
import { getDb } from "../db";

// Owner-only AI orchestration surface.
// Provider choice, fallbacks, approval gating, correlation IDs and cost/usage
// attribution belong to the canonical HRB AI gateway, never to the browser.

type ProviderRow = {
  id: number;
  provider_type: string;
  display_name: string;
  model_name: string | null;
  connection_status: string | null;
  is_active: boolean;
  last_tested_at: Date | string | null;
};

const taskType = z.enum(["code", "docs", "analysis", "contracts", "general"]);

async function requireDb() {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  return db;
}

function ownerInvocation(input: {
  tenantId: string;
  userId: string;
  taskType: z.infer<typeof taskType>;
  prompt: string;
  context?: string;
  maxTokens?: number;
  externalProcessingApproved: boolean;
}) {
  return hrbChatCompletion({
    messages: [
      ...(input.context ? [{ role: "system" as const, content: input.context }] : []),
      { role: "user" as const, content: input.prompt },
    ],
    max_tokens: input.maxTokens ?? 2_000,
    tenant_id: input.tenantId,
    user_id: input.userId,
    agent_id: `owner-${input.taskType}-assistant`,
    request_kind: `owner_${input.taskType}_task`,
    local_only: true,
    external_processing_approved: false,
  });
}

export const aiOrchestratorRouter = router({
  /**
   * The owner probe preserves the legacy request shape but always targets the local model.
   */
  test: platformOwnerProcedure
    .input(z.object({ externalProcessingApproved: z.boolean().default(false) }))
    .mutation(async ({ ctx }) => {
      const tenantId = resolveTenantId(ctx.user);
      try {
        const result = await hrbChatCompletion({
          messages: [{ role: "user", content: "أجب بكلمة HRB فقط." }],
          max_tokens: 20,
          tenant_id: tenantId,
          user_id: String(ctx.user.id),
          agent_id: "owner-ai-gateway-probe",
          request_kind: "provider_test",
          local_only: true,
          external_processing_approved: false,
        });
        return {
          success: true as const,
          provider: result._hrb.provider_used,
          model: result.model,
          response: result.choices[0]?.message?.content ?? "",
          correlationId: result._hrb.correlation_id,
          latencyMs: result._hrb.latency_ms,
          usage: result.usage,
        };
      } catch (error) {
        const safe = aiErrorToArabic(error);
        return {
          success: false as const,
          error: safe.message,
          correlationId: safe.correlation_id,
        };
      }
    }),

  buildPreview: platformOwnerProcedure
    .input(z.object({ description: z.string().trim().min(3).max(1200) }))
    .mutation(({ ctx, input }) => compileApp(input.description, {
      tenant: resolveTenantId(ctx.user), author: String(ctx.user.id), budgetHalalas: 0,
    })),

  execute: platformOwnerProcedure
    .input(z.object({
      taskType,
      prompt: z.string().trim().min(1).max(20_000),
      context: z.string().trim().max(20_000).optional(),
      maxTokens: z.number().int().min(32).max(8_000).optional(),
      externalProcessingApproved: z.boolean().default(false),
    }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);
      try {
        const result = await ownerInvocation({
          tenantId,
          userId: String(ctx.user.id),
          taskType: input.taskType,
          prompt: input.prompt,
          context: input.context,
          maxTokens: input.maxTokens,
          externalProcessingApproved: input.externalProcessingApproved,
        });
        return {
          success: true as const,
          taskType: input.taskType,
          provider: result._hrb.provider_used,
          model: result.model,
          response: result.choices[0]?.message?.content ?? "",
          correlationId: result._hrb.correlation_id,
          latencyMs: result._hrb.latency_ms,
          usage: result.usage,
        };
      } catch (error) {
        const safe = aiErrorToArabic(error);
        return {
          success: false as const,
          taskType: input.taskType,
          error: safe.message,
          correlationId: safe.correlation_id,
        };
      }
    }),

  /**
   * Status is a read-only owner view. It performs no provider health request and
   * never fabricates ACTIVE/STANDBY states. DB configuration and in-process
   * gateway state are reported independently.
   */
  status: platformOwnerProcedure.query(async ({ ctx }) => {
    const tenantId = resolveTenantId(ctx.user);
    const db = await requireDb();
    const providerResult = await db.execute(sql`
      SELECT id, provider_type, COALESCE(display_name, name) AS display_name,
             model_name, connection_status, is_active, last_tested_at
      FROM ai_providers
      WHERE tenant_id = ${tenantId}
      ORDER BY is_default DESC, is_active DESC, id ASC
    `);
    const usageResult = await db.execute(sql`
      SELECT COUNT(*)::int AS requests,
             COALESCE(SUM(total_tokens), 0)::bigint AS tokens,
             COALESCE(SUM(cost_sar), 0)::numeric AS cost_sar,
             MAX(created_at) AS last_request_at
      FROM ai_usage_log
      WHERE tenant_id = ${tenantId}
        AND created_at >= NOW() - INTERVAL '30 days'
    `);
    const usage = usageResult.rows[0] as Record<string, unknown> | undefined;
    const providers = providerResult.rows as ProviderRow[];

    return {
      providers: providers.map(provider => ({
        id: provider.id,
        providerType: provider.provider_type,
        displayName: provider.display_name,
        model: provider.model_name,
        configuredStatus: provider.connection_status ?? "NOT_CONFIGURED",
        enabled: Boolean(provider.is_active),
        lastTestedAt: provider.last_tested_at,
      })),
      gateway: {
        externalProcessingEnabled: process.env.HRB_AI_EXTERNAL_PROCESSING_ENABLED === "true",
        runtimeStates: {
          local: getProviderState("hrb-local-coordinator"),
          n8n: getProviderState("n8n"),
          openai: getProviderState("openai"),
          deepseek: getProviderState("deepseek"),
        },
        externalHealthCheckPerformed: false,
      },
      usage30d: {
        requests: Number(usage?.requests ?? 0),
        tokens: Number(usage?.tokens ?? 0),
        costSar: Number(usage?.cost_sar ?? 0),
        lastRequestAt: usage?.last_request_at ?? null,
      },
      secretValuesIncluded: false,
      lastUpdated: new Date().toISOString(),
    };
  }),
});
