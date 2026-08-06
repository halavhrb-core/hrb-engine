/**
 * HRB Chat Router — موحد لجميع مساعدي القطاعات
 * - يستخدم hrbChatCompletion (OpenAI → DeepSeek → Manus Forge)
 * - يحفظ سياق المحادثة حسب tenant_id + user_id + session_id
 * - لا يرسل الطلب من المتصفح مباشرة إلى أي مزود
 * - لا يكشف اسم المزود أو الخطأ التقني للعميل
 */

import { z } from 'zod';
import { router, protectedProcedure, publicProcedure } from '../_core/trpc';
import { hrbChatCompletion, aiErrorToArabic, getProviderState } from '../_core/aiProviderAdapter';
import type { ChatMessage } from '../_core/aiProviderAdapter';

// In-memory session store (يُستبدل بـ PostgreSQL عند توفر الاتصال)
const sessionStore = new Map<string, ChatMessage[]>();

const SECTOR_SYSTEM_PROMPTS: Record<string, string> = {
  logistics: 'أنت مساعد لوجستي متخصص في إدارة الشحنات والأساطيل والسائقين. أجب باللغة العربية بشكل مختصر ومفيد.',
  accounting: 'أنت مساعد محاسبي متخصص في القيود والفواتير وZATCA والتقارير المالية. أجب باللغة العربية.',
  hr: 'أنت مساعد موارد بشرية متخصص في الموظفين والرواتب والإجازات. أجب باللغة العربية.',
  legal: 'أنت مستشار قانوني متخصص في الأنظمة السعودية والعقود التجارية. أجب باللغة العربية.',
  reports: 'أنت محلل بيانات متخصص في تقارير الأعمال والإحصاءات. أجب باللغة العربية.',
  sales: 'أنت مساعد مبيعات متخصص في العروض والعملاء والعقود. أجب باللغة العربية.',
  general: 'أنت مساعد HRB الذكي لإدارة الأعمال. أجب باللغة العربية بشكل مختصر ومفيد.',
};

export const chatRouter = router({
  // حالة المزودين
  providerStatus: publicProcedure.query(() => {
    return {
      openai: getProviderState('openai'),
      deepseek: getProviderState('deepseek'),
      manus_forge: getProviderState('manus-forge'),
    };
  }),

  // إرسال رسالة
  send: protectedProcedure
    .input(z.object({
      sector: z.enum(['logistics', 'accounting', 'hr', 'legal', 'reports', 'sales', 'general']).default('general'),
      message: z.string().min(1).max(4000),
      session_id: z.string().default('default'),
    }))
    .mutation(async ({ input, ctx }) => {
      const userId = ctx.user?.id ?? 'anonymous';
      const tenantId = (ctx.user as Record<string, unknown>)?.tenantId as string ?? 'default';
      const sessionKey = `${tenantId}:${userId}:${input.session_id}:${input.sector}`;

      // استرجاع سياق المحادثة
      const history = sessionStore.get(sessionKey) ?? [];

      // بناء الرسائل
      const systemPrompt = SECTOR_SYSTEM_PROMPTS[input.sector] ?? SECTOR_SYSTEM_PROMPTS.general;
      const messages: ChatMessage[] = [
        { role: 'system', content: systemPrompt },
        ...history.slice(-10), // آخر 10 رسائل للسياق
        { role: 'user', content: input.message },
      ];

      try {
        const result = await hrbChatCompletion({
          messages,
          tenant_id: tenantId,
          user_id: String(userId),
          session_id: input.session_id,
        });

        const assistantMessage = result.choices[0]?.message?.content ?? '';

        // حفظ السياق (user + assistant)
        const updatedHistory: ChatMessage[] = [
          ...history,
          { role: 'user', content: input.message },
          { role: 'assistant', content: assistantMessage },
        ];
        // احتفظ بآخر 20 رسالة فقط
        sessionStore.set(sessionKey, updatedHistory.slice(-20));

        return {
          ok: true,
          message: assistantMessage,
          session_id: input.session_id,
          // لا نُرسل _hrb للعميل
        };
      } catch (err) {
        const { message, correlation_id } = aiErrorToArabic(err);
        return {
          ok: false,
          message,
          correlation_id,
          session_id: input.session_id,
        };
      }
    }),

  // مسح سياق المحادثة
  clearSession: protectedProcedure
    .input(z.object({
      sector: z.string().default('general'),
      session_id: z.string().default('default'),
    }))
    .mutation(({ input, ctx }) => {
      const userId = ctx.user?.id ?? 'anonymous';
      const tenantId = (ctx.user as Record<string, unknown>)?.tenantId as string ?? 'default';
      const sessionKey = `${tenantId}:${userId}:${input.session_id}:${input.sector}`;
      sessionStore.delete(sessionKey);
      return { ok: true };
    }),

  // استرجاع سياق المحادثة
  getHistory: protectedProcedure
    .input(z.object({
      sector: z.string().default('general'),
      session_id: z.string().default('default'),
    }))
    .query(({ input, ctx }) => {
      const userId = ctx.user?.id ?? 'anonymous';
      const tenantId = (ctx.user as Record<string, unknown>)?.tenantId as string ?? 'default';
      const sessionKey = `${tenantId}:${userId}:${input.session_id}:${input.sector}`;
      const history = sessionStore.get(sessionKey) ?? [];
      // نُرجع فقط user/assistant (لا system)
      return history.filter(m => m.role !== 'system');
    }),
});
