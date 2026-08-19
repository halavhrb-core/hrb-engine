import { z } from "zod";
import { and, desc, eq, gte } from "drizzle-orm";
import { auditTrail as auditLogs } from "../../drizzle/schema";
import { enterpriseProcedure, router } from "../_core/trpc";
import { computeAuditHash, recordAuditEvent } from "../auth/auditRecorder";
import { requireDb, resolveTenantId } from "./_helpers";

const auditProcedure = enterpriseProcedure("admin", "admin");

function verifyRows(logs: Array<typeof auditLogs.$inferSelect>) {
  let broken = 0;
  let missingHashes = 0;
  let prevHash = "0".repeat(64);

  for (const log of logs) {
    if (!log.hashChain) {
      missingHashes += 1;
      // A missing hash is a chain break and cannot become the head for the next
      // record. Keep the last verified head so later records also reveal that
      // they do not cryptographically bridge the gap.
      broken += 1;
      continue;
    }
    const expected = computeAuditHash(prevHash, {
      action: log.action,
      entityType: log.entityType ?? null,
      entityId: log.entityId ?? null,
      userId: log.actorId ?? null,
    });
    if (log.hashChain !== expected) broken += 1;
    prevHash = log.hashChain;
  }

  return {
    total: logs.length,
    broken,
    missingHashes,
    intact: Math.max(0, logs.length - broken),
    chainValid: logs.length > 0 && broken === 0 && missingHashes === 0,
  };
}

export const auditLogsRouter = router({
  /**
   * Administrative append endpoint. Business code should normally call the
   * canonical recorder internally; this endpoint is retained for controlled
   * owner tooling and uses the same serialized hash-chain writer.
   */
  write: auditProcedure
    .input(z.object({
      action: z.string().min(1).max(128),
      entityType: z.string().min(1).max(64),
      entityId: z.number().optional(),
      oldValue: z.unknown().optional(),
      newValue: z.unknown().optional(),
      deviceId: z.string().max(128).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);
      await recordAuditEvent({
        tenantId,
        userId: ctx.user.id,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        oldValue: input.oldValue,
        correlationId: input.deviceId,
        metadata: input.newValue === undefined ? null : { suppliedNewValue: input.newValue },
        auditStatus: "success",
      });
      return { success: true } as const;
    }),

  list: auditProcedure
    .input(z.object({
      entityType: z.string().optional(),
      entityId: z.number().optional(),
      limit: z.number().min(1).max(200).default(50),
      since: z.string().optional(),
    }))
    .query(async ({ ctx, input }) => {
      const tenantId = resolveTenantId(ctx.user);
      const db = await requireDb();
      const conditions = [eq(auditLogs.tenantId, tenantId)];
      if (input.entityType) conditions.push(eq(auditLogs.entityType, input.entityType));
      if (input.entityId != null) conditions.push(eq(auditLogs.entityId, String(input.entityId)));
      if (input.since) conditions.push(gte(auditLogs.createdAt, input.since));
      return db
        .select()
        .from(auditLogs)
        .where(and(...conditions))
        .orderBy(desc(auditLogs.createdAt))
        .limit(input.limit);
    }),

  verifyChain: auditProcedure.query(async ({ ctx }) => {
    const tenantId = resolveTenantId(ctx.user);
    const db = await requireDb();
    const logs = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.tenantId, tenantId))
      .orderBy(auditLogs.id)
      .limit(10_000);
    return verifyRows(logs);
  }),

  stats: auditProcedure.query(async ({ ctx }) => {
    const tenantId = resolveTenantId(ctx.user);
    const db = await requireDb();
    const all = await db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.tenantId, tenantId))
      .orderBy(auditLogs.id)
      .limit(10_000);
    const verification = verifyRows(all);
    const uniqueUsers = new Set(all.map(row => row.actorId).filter(Boolean)).size;
    return {
      totalEntries: all.length,
      uniqueUsers,
      chainBreaks: verification.broken,
      missingHashes: verification.missingHashes,
      chainValid: verification.chainValid,
      // Deletion cannot be reconstructed from the current table alone. Do not
      // assert a fabricated zero; expose the evidence state explicitly.
      deletedEntries: null,
      deletionEvidence: "not_measured" as const,
    };
  }),
});
