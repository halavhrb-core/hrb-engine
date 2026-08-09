import { z } from 'zod';
import { protectedProcedure, router } from '../_core/trpc';
import { getDb } from '../db';
import { approvals } from '../../drizzle/schema';
import { eq, and, desc } from 'drizzle-orm';

export const approvalsRouter = router({
  listPending: protectedProcedure.query(async ({ ctx }) => {
    const tenantId = (ctx.user as any).tenantId ?? 1;
    const db = (await getDb())!;
    return db.select().from(approvals)
      .where(and(eq(approvals.tenantId, tenantId), eq(approvals.status, 'pending')))
      .orderBy(desc(approvals.requestedAt))
      .limit(50);
  }),

  request: protectedProcedure
    .input(z.object({
      entityType: z.string().min(1).max(64),
      entityId: z.number(),
      notes: z.string().max(1000).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = (ctx.user as any).tenantId ?? 1;
      const userId = (ctx.user as any).id ?? 1;
      const db = (await getDb())!;
      return db.insert(approvals).values({
        tenantId,
        entityType: input.entityType,
        entityId: input.entityId,
        requestedBy: userId,
        status: 'pending',
        notes: input.notes,
      });
    }),

  decide: protectedProcedure
    .input(z.object({
      id: z.number(),
      decision: z.enum(['approved', 'rejected', 'escalated']),
      notes: z.string().max(1000).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = (ctx.user as any).tenantId ?? 1;
      const userId = (ctx.user as any).id ?? 1;
      const db = (await getDb())!;
      return db.update(approvals)
        .set({ status: input.decision, approvedBy: userId, notes: input.notes, decidedAt: new Date() })
        .where(and(eq(approvals.id, input.id), eq(approvals.tenantId, tenantId)));
    }),

  stats: protectedProcedure.query(async ({ ctx }) => {
    const tenantId = (ctx.user as any).tenantId ?? 1;
    const db = (await getDb())!;
    const all = await db.select().from(approvals).where(eq(approvals.tenantId, tenantId));
    return {
      pending: all.filter((a: any) => a.status === 'pending').length,
      approved: all.filter((a: any) => a.status === 'approved').length,
      rejected: all.filter((a: any) => a.status === 'rejected').length,
      escalated: all.filter((a: any) => a.status === 'escalated').length,
    };
  }),
});
