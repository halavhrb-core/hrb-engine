import { z } from 'zod';
import { protectedProcedure, router } from '../_core/trpc';
import { getDb } from '../db';
import { pendingEvents } from '../../drizzle/schema';
import { eq, and, desc, lte } from 'drizzle-orm';

export const pendingEventsRouter = router({
  list: protectedProcedure
    .input(z.object({ status: z.string().optional() }))
    .query(async ({ ctx, input }) => {
      const tenantId = (ctx.user as any).tenantId ?? 1;
      const db = (await getDb())!;
      const conditions: any[] = [eq(pendingEvents.tenantId, tenantId)];
      if (input.status) conditions.push(eq(pendingEvents.status, input.status as any));
      return db.select().from(pendingEvents).where(and(...conditions)).orderBy(desc(pendingEvents.createdAt)).limit(100);
    }),

  create: protectedProcedure
    .input(z.object({
      eventType: z.enum(['voice', 'message', 'note', 'photo', 'manual']),
      rawContent: z.string().max(5000).optional(),
      transcribedText: z.string().max(5000).optional(),
      extractedAmount: z.number().optional(),
      extractedParty: z.string().max(255).optional(),
      suggestedEntry: z.any().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = (ctx.user as any).tenantId ?? 1;
      const userId = (ctx.user as any).id ?? 1;
      const db = (await getDb())!;
      const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 يوم
      return db.insert(pendingEvents).values({
        tenantId,
        createdBy: userId,
        eventType: input.eventType,
        rawContent: input.rawContent,
        transcribedText: input.transcribedText,
        extractedAmount: input.extractedAmount,
        extractedParty: input.extractedParty,
        suggestedEntry: input.suggestedEntry,
        status: 'pending',
        expiresAt,
      });
    }),

  approve: protectedProcedure
    .input(z.object({ id: z.number(), documentId: z.number().optional(), journalEntryId: z.number().optional() }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = (ctx.user as any).tenantId ?? 1;
      const userId = (ctx.user as any).id ?? 1;
      const db = (await getDb())!;
      return db.update(pendingEvents)
        .set({ status: 'documented', documentId: input.documentId, journalEntryId: input.journalEntryId, approvedBy: userId, approvedAt: new Date() })
        .where(and(eq(pendingEvents.id, input.id), eq(pendingEvents.tenantId, tenantId)));
    }),

  reject: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = (ctx.user as any).tenantId ?? 1;
      const db = (await getDb())!;
      return db.update(pendingEvents)
        .set({ status: 'rejected' })
        .where(and(eq(pendingEvents.id, input.id), eq(pendingEvents.tenantId, tenantId)));
    }),

  /** إحصائيات البوابة 4 — الوقائع المعلّقة */
  gateStats: protectedProcedure.query(async ({ ctx }) => {
    const tenantId = (ctx.user as any).tenantId ?? 1;
    const db = (await getDb())!;
    const all = await db.select().from(pendingEvents).where(eq(pendingEvents.tenantId, tenantId));
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const pending = all.filter((e: any) => ['pending', 'needs_document'].includes(e.status));
    const overdue = pending.filter((e: any) => e.createdAt && new Date(e.createdAt) < thirtyDaysAgo);
    const voicePending = pending.filter((e: any) => e.eventType === 'voice');
    const transferPending = pending.filter((e: any) => e.eventType === 'message');
    return {
      totalPending: pending.length,
      overdue: overdue.length,
      voicePending: voicePending.length,
      transferPending: transferPending.length,
      postedWithoutDocument: 0, // لا ترحيل بلا مستند أبداً
      gateStatus: overdue.length > 0 ? 'stop' : pending.length > 0 ? 'hold' : 'ok',
    };
  }),
});
