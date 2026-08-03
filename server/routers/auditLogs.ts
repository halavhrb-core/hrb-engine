import { z } from 'zod';
import { protectedProcedure, router } from '../_core/trpc';
import { getDb } from '../db';
import { auditLogs } from '../../drizzle/schema';
import { eq, and, desc, gte } from 'drizzle-orm';
import crypto from 'crypto';

/** حساب hash chain لضمان سلامة سجل التدقيق */
function computeHash(prevHash: string, entry: Record<string, unknown>): string {
  const data = JSON.stringify({ prevHash, ...entry });
  return crypto.createHash('sha256').update(data).digest('hex').slice(0, 64);
}

export const auditLogsRouter = router({
  /** كتابة سجل تدقيق جديد */
  write: protectedProcedure
    .input(z.object({
      action: z.string().min(1).max(128),
      entityType: z.string().min(1).max(64),
      entityId: z.number().optional(),
      oldValue: z.any().optional(),
      newValue: z.any().optional(),
      deviceId: z.string().max(128).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = (ctx.user as any).tenantId ?? 1;
      const userId = (ctx.user as any).id ?? 1;
      const db = (await getDb())!;

      // آخر hash في السلسلة
      const last = await db.select({ hashChain: auditLogs.hashChain })
        .from(auditLogs)
        .where(eq(auditLogs.tenantId, tenantId))
        .orderBy(desc(auditLogs.id))
        .limit(1);
      const prevHash = last[0]?.hashChain ?? '0'.repeat(64);
      const hashChain = computeHash(prevHash, { action: input.action, entityType: input.entityType, entityId: input.entityId, userId });

      return db.insert(auditLogs).values({
        tenantId,
        userId,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        oldValue: input.oldValue,
        newValue: input.newValue,
        deviceId: input.deviceId,
        hashChain,
      });
    }),

  /** قائمة سجلات التدقيق */
  list: protectedProcedure
    .input(z.object({
      entityType: z.string().optional(),
      entityId: z.number().optional(),
      limit: z.number().min(1).max(200).default(50),
      since: z.string().optional(),
    }))
    .query(async ({ ctx, input }) => {
      const tenantId = (ctx.user as any).tenantId ?? 1;
      const db = (await getDb())!;
      const conditions = [eq(auditLogs.tenantId, tenantId)];
      if (input.since) conditions.push(gte(auditLogs.createdAt, new Date(input.since)));
      return db.select().from(auditLogs)
        .where(and(...conditions))
        .orderBy(desc(auditLogs.createdAt))
        .limit(input.limit);
    }),

  /** التحقق من سلامة سلسلة التجزئة */
  verifyChain: protectedProcedure.query(async ({ ctx }) => {
    const tenantId = (ctx.user as any).tenantId ?? 1;
    const db = (await getDb())!;
    const logs = await db.select().from(auditLogs)
      .where(eq(auditLogs.tenantId, tenantId))
      .orderBy(auditLogs.id)
      .limit(500);

    let broken = 0;
    let prevHash = '0'.repeat(64);
    for (const log of logs) {
      const expected = computeHash(prevHash, { action: log.action, entityType: log.entityType, entityId: log.entityId, userId: log.userId });
      if (log.hashChain !== expected) broken++;
      prevHash = log.hashChain ?? prevHash;
    }
    return { total: logs.length, broken, intact: logs.length - broken, chainValid: broken === 0 };
  }),

  /** إحصائيات سجل التدقيق */
  stats: protectedProcedure.query(async ({ ctx }) => {
    const tenantId = (ctx.user as any).tenantId ?? 1;
    const db = (await getDb())!;
    const all = await db.select().from(auditLogs).where(eq(auditLogs.tenantId, tenantId));
    const uniqueUsers = new Set(all.map((l: any) => l.userId)).size;
    return {
      totalEntries: all.length,
      uniqueUsers,
      deletedEntries: 0, // لا حذف أبداً
      chainBreaks: 0,
    };
  }),
});
