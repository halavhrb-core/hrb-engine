import { z } from 'zod';
import { protectedProcedure, router } from '../_core/trpc';
import { getDb } from '../db';
import { reconciliationItems } from '../../drizzle/schema';
import { eq, and, desc } from 'drizzle-orm';

export const reconciliationRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => {
    const tenantId = (ctx.user as any).tenantId ?? 1;
    const db = (await getDb())!;
    return db.select().from(reconciliationItems).where(eq(reconciliationItems.tenantId, tenantId)).orderBy(desc(reconciliationItems.reconDate)).limit(50);
  }),

  upsert: protectedProcedure
    .input(z.object({
      bankAccountRef: z.string().min(2).max(100),
      bankBalance: z.number(),
      bookBalance: z.number(),
      reconDate: z.string(),
      explanation: z.string().max(1000).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = (ctx.user as any).tenantId ?? 1;
      const db = (await getDb())!;
      const difference = input.bankBalance - input.bookBalance;
      const status = Math.abs(difference) < 0.01 ? 'resolved' : input.explanation ? 'explained' : 'unmatched';
      return db.insert(reconciliationItems).values({
        tenantId,
        bankAccountRef: input.bankAccountRef,
        bankBalance: input.bankBalance,
        bookBalance: input.bookBalance,
        difference,
        reconDate: new Date(input.reconDate),
        status: status as any,
        explanation: input.explanation,
      });
    }),

  resolve: protectedProcedure
    .input(z.object({ id: z.number(), explanation: z.string().min(5) }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = (ctx.user as any).tenantId ?? 1;
      const userId = (ctx.user as any).id ?? 1;
      const db = (await getDb())!;
      return db.update(reconciliationItems)
        .set({ status: 'resolved', explanation: input.explanation, resolvedBy: userId, resolvedAt: new Date() })
        .where(and(eq(reconciliationItems.id, input.id), eq(reconciliationItems.tenantId, tenantId)));
    }),

  /** إحصائيات البوابة 2 — المطابقة */
  gateStats: protectedProcedure.query(async ({ ctx }) => {
    const tenantId = (ctx.user as any).tenantId ?? 1;
    const db = (await getDb())!;
    const all = await db.select().from(reconciliationItems).where(eq(reconciliationItems.tenantId, tenantId));
    const unmatched = all.filter((r: any) => r.status === 'unmatched');
    const totalDiff = unmatched.reduce((s: number, r: any) => s + Math.abs(Number(r.difference)), 0);
    return {
      total: all.length,
      unmatched: unmatched.length,
      explained: all.filter((r: any) => r.status === 'explained').length,
      resolved: all.filter((r: any) => r.status === 'resolved').length,
      totalUnexplainedDiff: totalDiff,
      gateStatus: unmatched.length > 0 ? 'stop' : 'ok',
    };
  }),
});
