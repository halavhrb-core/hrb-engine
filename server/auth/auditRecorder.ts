// ════════════════════════════════════════════════════════════════════════════
// Audit recording — one canonical append path for audit_trail.
//
// Every new row is serialized behind a tenant-scoped PostgreSQL advisory lock,
// chained to the previous row, and inserted inside the same transaction. This
// prevents two concurrent writers from reading the same chain head and creating
// a fork. Historical rows are never backfilled: a missing historical hash must
// remain visible as missing evidence rather than being rewritten after the fact.
// ════════════════════════════════════════════════════════════════════════════

import crypto from "node:crypto";
import { desc, eq, sql } from "drizzle-orm";
import { getDb } from "../db";
import { auditTrail } from "../../drizzle/schema";

export interface AuditEvent {
  action: string;
  entityType?: string | null;
  entityId?: string | number | null;
  userId?: string | number | null;
  tenantId?: string | null;
  ipAddress?: string | null;
  correlationId?: string | null;
  oldValue?: unknown;
  metadata?: Record<string, unknown> | null;
  auditStatus?: string | null;
  reason?: string | null;
  attempt?: number | null;
  role?: string | null;
  route?: string | null;
}

export interface AuditHashInput {
  action: string;
  entityType: string | null;
  entityId: string | null;
  userId: string | null;
}

/** Stable hash shape shared by writers and verification procedures. */
export function computeAuditHash(prevHash: string, entry: AuditHashInput): string {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify({ prevHash, ...entry }))
    .digest("hex")
    .slice(0, 64);
}

/**
 * Appends one tamper-evident audit row.
 *
 * Audit remains best-effort for callers: a telemetry failure must not replace
 * the business error that caused it. The failure is emitted to stderr with the
 * action and tenant so the platform monitor can surface it. Security-sensitive
 * callers that require an audit row as a transaction precondition should use a
 * dedicated transactional service instead of relying on this best-effort API.
 */
export async function recordAuditEvent(event: AuditEvent): Promise<void> {
  const tenantId = (event.tenantId ?? "default").trim() || "default";
  const actorId = event.userId == null ? null : String(event.userId);
  const entityType = event.entityType ?? null;
  const entityId = event.entityId == null ? null : String(event.entityId);

  try {
    const db = await getDb();
    if (!db) {
      console.error(`[audit] database unavailable; action=${event.action} tenant=${tenantId}`);
      return;
    }

    const payload: Record<string, unknown> = { ...(event.metadata ?? {}) };
    if (event.auditStatus != null) payload.auditStatus = event.auditStatus;
    if (event.reason != null) payload.reason = event.reason;
    if (event.attempt != null) payload.attempt = event.attempt;
    if (event.role != null) payload.role = event.role;
    if (event.route != null) payload.route = event.route;

    await db.transaction(async tx => {
      // One lock namespace per tenant. The lock is released automatically with
      // the transaction, including on failure.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${tenantId}))`);

      const previous = await tx
        .select({ hashChain: auditTrail.hashChain })
        .from(auditTrail)
        .where(eq(auditTrail.tenantId, tenantId))
        .orderBy(desc(auditTrail.id))
        .limit(1);
      const prevHash = previous[0]?.hashChain ?? "0".repeat(64);
      const hashChain = computeAuditHash(prevHash, {
        action: event.action,
        entityType,
        entityId,
        userId: actorId,
      });

      await tx.insert(auditTrail).values({
        tenantId,
        actorId,
        action: event.action,
        entityType,
        entityId,
        oldValue: event.oldValue === undefined ? null : (event.oldValue as never),
        newValue: (Object.keys(payload).length > 0 ? payload : null) as never,
        ipAddress: event.ipAddress ?? null,
        correlationId: event.correlationId ?? null,
        hashChain,
      });
    });
  } catch (error) {
    console.error(
      `[audit] failed to record "${event.action}" for tenant=${tenantId}:`,
      error instanceof Error ? error.message : error,
    );
  }
}
