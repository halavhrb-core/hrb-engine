import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { aiErrorToArabic, getProviderState, hrbChatCompletion, type ChatMessage } from "../_core/aiProviderAdapter";
import { assertUserConsent } from "../_core/legalDataAdmission";
import { assertExternalTextAllowed } from "../_core/privacyGate";
import { admittedTenantProcedure, router, tenantProcedure } from "../_core/trpc";
import { getDb } from "../db";

async function requireDb() {
  const db = await getDb();
  if (!db) {
    throw new TRPCError({ code: "SERVICE_UNAVAILABLE", message: "حفظ المحادثات غير متاح مؤقتاً" });
  }
  return db;
}

async function loadSession(tenantId: string, userId: number, sessionId: string): Promise<ChatMessage[]> {
  const db = await requireDb();
  const result = await db.execute(sql`
    SELECT role, content
    FROM chat_sessions
    WHERE tenant_id = ${tenantId}
      AND user_id = ${userId}
      AND session_id = ${sessionId}
    ORDER BY created_at ASC
    LIMIT 50
  `);
  return result.rows
    .filter((row: any) => ["user", "assistant", "system"].includes(String(row.role)))
    .map((row: any) => ({ role: row.role as ChatMessage["role"], content: String(row.content) }));
}

async function saveMessage(input: {
  tenantId: string;
  userId: number;
  sessionId: string;
  sector?: string;
  role: ChatMessage["role"];
  content: string;
  provider?: string;
  model?: string;
  tokensUsed?: number;
  correlationId: string;
}): Promise<void> {
  const db = await requireDb();
  await db.execute(sql`
    INSERT INTO chat_sessions
      (tenant_id, user_id, session_id, sector, role, content, provider, model,
       tokens_used, correlation_id, external_processing_consent_at, created_at)
    VALUES
      (${input.tenantId}, ${input.userId}, ${input.sessionId}, ${input.sector ?? null},
       ${input.role}, ${input.content}, ${input.provider ?? null}, ${input.model ?? null},
       ${input.tokensUsed ?? null}, ${input.correlationId}, NOW(), ${Date.now()})
  `);
}

export const chatRouter = router({
  send: admittedTenantProcedure
    .input(z.object({
      message: z.string().trim().min(1).max(4000),
      sessionId: z.string().min(1).max(64),
      sector: z.string().max(50).optional(),
      allowExternalProcessing: z.literal(true),
    }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.user!.id;
      await assertUserConsent(ctx.tenantId, userId, "ai_external_processing");
      assertExternalTextAllowed(input.message, input.allowExternalProcessing);
      const correlationId = randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase();
      const history = await loadSession(ctx.tenantId, userId, input.sessionId);

      const messages: ChatMessage[] = [
        {
          role: "system",
          content: `أنت مساعد منصة HRB لقطاع ${input.sector ?? "عام"}. أجب بالعربية بإيجاز ودقة. لا تطلب أو تعرض بيانات شخصية أو أسراراً أو أسماء مزودي الخدمة.`,
        },
        ...history.slice(-10),
        { role: "user", content: input.message },
      ];

      try {
        const result = await hrbChatCompletion({
          messages,
          tenant_id: ctx.tenantId,
          user_id: String(userId),
          session_id: input.sessionId,
          external_processing_approved: true,
        });
        const reply = result.choices[0]?.message?.content?.trim() || "تعذر إنشاء الإجابة";

        await saveMessage({
          tenantId: ctx.tenantId,
          userId,
          sessionId: input.sessionId,
          sector: input.sector,
          role: "user",
          content: input.message,
          correlationId,
        });
        await saveMessage({
          tenantId: ctx.tenantId,
          userId,
          sessionId: input.sessionId,
          sector: input.sector,
          role: "assistant",
          content: reply,
          provider: result._hrb.provider_used,
          model: result.model,
          tokensUsed: result.usage?.total_tokens,
          correlationId,
        });

        return { reply, correlationId, status: "success" as const, provider: result._hrb.provider_used };
      } catch (error) {
        const safe = aiErrorToArabic(error);
        return {
          reply: safe.message,
          correlationId: safe.correlation_id || correlationId,
          status: "error" as const,
          provider: "unavailable",
        };
      }
    }),

  history: admittedTenantProcedure
    .input(z.object({
      sessionId: z.string().min(1).max(64),
      limit: z.number().int().min(1).max(50).default(20),
    }))
    .query(async ({ ctx, input }) => {
      const messages = await loadSession(ctx.tenantId, ctx.user!.id, input.sessionId);
      return { messages: messages.slice(-input.limit) };
    }),

  providerStatus: tenantProcedure.query(() => {
    if (process.env.HRB_AI_EXTERNAL_PROCESSING_ENABLED !== "true") {
      return {
        available: false,
        status: "DISABLED" as const,
        providers: { n8n: "DISABLED", openai: "DISABLED", deepseek: "DISABLED" },
      };
    }
    const n8nState = getProviderState("n8n");
    const openaiState = getProviderState("openai");
    const deepseekState = getProviderState("deepseek");
    const states = [n8nState, openaiState, deepseekState];
    const status = states.includes("ACTIVE")
      ? "ACTIVE"
      : states.every(value => value === "NOT_CONFIGURED")
        ? "NOT_CONFIGURED"
        : "DEGRADED";
    return {
      available: status === "ACTIVE",
      status,
      providers: { n8n: n8nState, openai: openaiState, deepseek: deepseekState },
    };
  }),
});
