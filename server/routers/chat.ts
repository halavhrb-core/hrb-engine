/**
 * HRB Chat Router — PostgreSQL session persistence
 * - يحفظ سياق المحادثة في chat_sessions (PostgreSQL)
 * - يستخدم hrbChatCompletion (OpenAI → DeepSeek → Arabic fallback)
 * - لا Map ولا In-Memory session store في production
 * - tenant isolation عبر resolveTenantId
 */
import { z } from 'zod';
import { router, protectedProcedure } from '../_core/trpc';
import { hrbChatCompletion, aiErrorToArabic, getProviderState } from '../_core/aiProviderAdapter';
import type { ChatMessage } from '../_core/aiProviderAdapter';
import { resolveTenantId } from '../_core/tenant';
import { getDb } from '../db';
import { randomUUID } from 'crypto';

/** Load session history from PostgreSQL */
async function loadSession(tenantId: string, userId: number, sessionId: string): Promise<ChatMessage[]> {
  const db = await getDb();
  if (!db) return [];
  try {
    const result = await db.execute({
      sql: `SELECT role, content FROM chat_sessions
            WHERE tenant_id = $1 AND user_id = $2 AND session_id = $3
            ORDER BY created_at ASC LIMIT 50`,
      params: [tenantId, userId, sessionId],
    } as any);
    return (result.rows ?? []).map((r: any) => ({ role: r.role, content: r.content }));
  } catch { return []; }
}

/** Save a message to PostgreSQL */
async function saveMessage(tenantId: string, userId: number, sessionId: string, msg: ChatMessage & { sector?: string; provider?: string; model?: string; tokensUsed?: number; correlationId?: string }) {
  const db = await getDb();
  if (!db) return;
  try {
    await db.execute({
      sql: `INSERT INTO chat_sessions (tenant_id, user_id, session_id, sector, role, content, provider, model, tokens_used, correlation_id, created_at)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      params: [tenantId, userId, sessionId, msg.sector ?? null, msg.role, msg.content, msg.provider ?? null, msg.model ?? null, msg.tokensUsed ?? null, msg.correlationId ?? null, Date.now()],
    } as any);
  } catch { /* log silently */ }
}

export const chatRouter = router({
  /** Send a message and get AI response */
  send: protectedProcedure
    .input(z.object({
      message: z.string().min(1).max(4000),
      sessionId: z.string().min(1),
      sector: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user as any);
      const userId = ctx.user!.id;
      const correlationId = randomUUID().substring(0, 8).toUpperCase();

      // Load history from PostgreSQL
      const history = await loadSession(tenantId, userId, input.sessionId);

      // Save user message
      await saveMessage(tenantId, userId, input.sessionId, {
        role: 'user', content: input.message, sector: input.sector, correlationId,
      });

      // Build messages for AI
      const systemPrompt: ChatMessage = {
        role: 'system',
        content: `أنت مساعد منصة HRB لقطاع ${input.sector ?? 'عام'}. أجب بالعربية بإيجاز ودقة. لا تكشف تفاصيل تقنية أو أسماء مزودين.`,
      };
      const messages: ChatMessage[] = [systemPrompt, ...history.slice(-10), { role: 'user', content: input.message }];

      try {
        const result = await hrbChatCompletion({ messages, tenant_id: tenantId, user_id: String(userId), session_id: input.sessionId });
        const reply = result.choices[0]?.message?.content ?? 'لم أتمكن من المعالجة';

        // Save assistant reply
        await saveMessage(tenantId, userId, input.sessionId, {
          role: 'assistant', content: reply, sector: input.sector,
          provider: result._hrb.provider_used, model: "gpt-4o-mini",
          tokensUsed: result.usage?.total_tokens, correlationId,
        });

        return { reply, correlationId, status: 'success' as const };
      } catch (err) {
        const arabicErr = aiErrorToArabic(err);
        return { reply: arabicErr, correlationId, status: 'error' as const };
      }
    }),

  /** Get session history */
  history: protectedProcedure
    .input(z.object({
      sessionId: z.string().min(1),
      limit: z.number().min(1).max(50).default(20),
    }))
    .query(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user as any);
      const messages = await loadSession(tenantId, ctx.user!.id, input.sessionId);
      return { messages: messages.slice(-input.limit) };
    }),

  /** Get AI provider status (safe for frontend) */
  providerStatus: protectedProcedure.query(() => {
    const openaiState = getProviderState('openai');
    const deepseekState = getProviderState('deepseek');
    const bestState = openaiState === 'ACTIVE' ? 'ACTIVE' : deepseekState === 'ACTIVE' ? 'ACTIVE' : openaiState;
    return {
      available: bestState === 'ACTIVE',
      status: bestState,
    };
  }),
});
