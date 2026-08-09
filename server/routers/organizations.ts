import { z } from 'zod';
import { protectedProcedure, router } from '../_core/trpc';
import { getDb } from '../db';
import { organizations } from '../../drizzle/schema';
import { eq, and } from 'drizzle-orm';

export const organizationsRouter = router({
  list: protectedProcedure.query(async ({ ctx }) => {
    const tenantId = (ctx.user as any).tenantId ?? 1;
    const db = (await getDb())!;
    return db.select().from(organizations).where(eq(organizations.tenantId, tenantId));
  }),

  create: protectedProcedure
    .input(z.object({
      name: z.string().min(2).max(255),
      type: z.enum(['holding', 'subsidiary', 'branch', 'partner']).default('subsidiary'),
      commercialRegNo: z.string().max(30).optional(),
      vatNumber: z.string().max(20).optional(),
      city: z.string().max(100).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = (ctx.user as any).tenantId ?? 1;
      const db = (await getDb())!;
      return db.insert(organizations).values({
        tenantId,
        name: input.name,
        type: input.type,
        commercialRegNo: input.commercialRegNo,
        vatNumber: input.vatNumber,
        city: input.city,
        status: 'active',
      });
    }),

  updateStatus: protectedProcedure
    .input(z.object({
      id: z.number(),
      status: z.enum(['active', 'suspended', 'archived']),
    }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = (ctx.user as any).tenantId ?? 1;
      const db = (await getDb())!;
      return db.update(organizations)
        .set({ status: input.status, updatedAt: new Date() })
        .where(and(eq(organizations.id, input.id), eq(organizations.tenantId, tenantId)));
    }),

  stats: protectedProcedure.query(async ({ ctx }) => {
    const tenantId = (ctx.user as any).tenantId ?? 1;
    const db = (await getDb())!;
    const all = await db.select().from(organizations).where(eq(organizations.tenantId, tenantId));
    return {
      total: all.length,
      active: all.filter((o: any) => o.status === 'active').length,
      suspended: all.filter((o: any) => o.status === 'suspended').length,
      archived: all.filter((o: any) => o.status === 'archived').length,
    };
  }),
});
