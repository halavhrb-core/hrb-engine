import { z } from 'zod';
import { protectedProcedure, router } from '../_core/trpc';
import { getDb } from '../db';
import { insuranceClaims } from '../../drizzle/schema';
import { eq, and, desc } from 'drizzle-orm';
// resolveTenantId refuses a missing tenant instead of assuming one. The
// previous `?? 1` meant any caller without a tenant read and wrote the claims
// of tenant 1 — on the most consequential data the platform holds.
import { resolveTenantId } from "./_helpers";

export const insuranceClaimsRouter = router({
  list: protectedProcedure
    .input(z.object({ status: z.string().optional() }))
    .query(async ({ ctx }) => {
      const tenantId = resolveTenantId(ctx.user);
      const db = (await getDb())!;
      return db.select().from(insuranceClaims)
        .where(eq(insuranceClaims.tenantId, tenantId))
        .orderBy(desc(insuranceClaims.createdAt))
        .limit(100);
    }),

  create: protectedProcedure
    .input(z.object({
      shipmentId: z.number().optional(),
      claimNumber: z.string().min(3).max(50),
      policyRef: z.string().max(100).optional(),
      claimType: z.enum(['damage', 'loss', 'theft', 'delay', 'other']),
      claimedAmount: z.number().positive().max(1_000_000),
      incidentDate: z.string().optional(),
      description: z.string().max(2000).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);
      const db = (await getDb())!;
      return db.insert(insuranceClaims).values({
        tenantId,
        shipmentId: input.shipmentId,
        claimNumber: input.claimNumber,
        policyRef: input.policyRef,
        claimType: input.claimType,
        // numeric(12,2) is carried as a string so the amount never passes through
        // a binary float. On an insurance claim a lost halala is a legal
        // discrepancy, not a rounding detail.
        claimedAmount: String(input.claimedAmount),
        status: 'draft',
        incidentDate: input.incidentDate ? new Date(input.incidentDate) : undefined,
        description: input.description,
      });
    }),

  submit: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);
      const db = (await getDb())!;
      return db.update(insuranceClaims)
        .set({ status: 'submitted', updatedAt: new Date() })
        .where(and(eq(insuranceClaims.id, input.id), eq(insuranceClaims.tenantId, tenantId)));
    }),

  summary: protectedProcedure.query(async ({ ctx }) => {
    const tenantId = resolveTenantId(ctx.user);
    const db = (await getDb())!;
    const all = await db.select().from(insuranceClaims).where(eq(insuranceClaims.tenantId, tenantId));
    const totalClaimed = all.reduce((s: number, c: any) => s + Number(c.claimedAmount || 0), 0);
    const totalApproved = all.reduce((s: number, c: any) => s + Number(c.approvedAmount || 0), 0);
    return {
      total: all.length,
      totalClaimed,
      totalApproved,
      pending: all.filter((c: any) => ['draft', 'submitted', 'under_review'].includes(c.status)).length,
      paid: all.filter((c: any) => c.status === 'paid').length,
      policyLimit: 1_000_000,
      remainingCoverage: Math.max(0, 1_000_000 - totalApproved),
    };
  }),
});
