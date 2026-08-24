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
export function computeAuditHash(
  prevHash: string,
  entry: AuditHashInput,
): string {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify({ prevHash, ...entry }))
    .digest("hex")
    .slice(0, 64);
}

const SENSITIVE_AUDIT_KEY =
  /(password|secret|token|authorization|cookie|api[_-]?key|credential)/i;
const SENSITIVE_AUDIT_VALUE =
  /(postgres(?:ql)?:\/\/[^\s:@/]+:[^\s@/]+@|bearer\s+[a-z0-9._~+/=-]{12,}|eyJ[a-z0-9_-]{12,}\.)/i;

/** Removes credential material before an audit payload reaches PostgreSQL. */
export function sanitizeAuditValue(value: unknown, depth = 0): unknown {
  if (depth > 5) return "[TRUNCATED]";
  if (typeof value === "string") {
    if (SENSITIVE_AUDIT_VALUE.test(value)) return "[REDACTED]";
    return value.length > 2_000 ? `${value.slice(0, 2_000)}[TRUNCATED]` : value;
  }
  if (Array.isArray(value)) {
    return value
      .slice(0, 100)
      .map((item) => sanitizeAuditValue(item, depth + 1));
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .slice(0, 100)
        .map(([key, item]) => [
          key,
          SENSITIVE_AUDIT_KEY.test(key)
            ? "[REDACTED]"
            : sanitizeAuditValue(item, depth + 1),
        ]),
    );
  }
  return value;
}

/**
 * Appends one tamper-evident audit row.
 *
 * Audit remains best-effort for callers: a telemetry failure must not replace
 * the business error that caused it. The failure is emitted to stderr without
 * action, tenant, exception, or payload values. Security-sensitive
 * callers that require an audit row as a transaction precondition should use a
 * dedicated transactional service instead of relying on this best-effort API.
 */
export async function recordAuditEvent(event: AuditEvent): Promise<void> {
  const action = /^[A-Za-z0-9_.:-]{1,128}$/.test(event.action)
    ? event.action
    : "invalid_audit_action";
  const tenantId = (event.tenantId ?? "default").trim() || "default";
  const actorId = event.userId == null ? null : String(event.userId);
  const entityType = event.entityType ?? null;
  const entityId = event.entityId == null ? null : String(event.entityId);

  try {
    const db = await getDb();
    if (!db) {
      console.error("[audit] database unavailable; event details redacted");
      return;
    }

    const payload = sanitizeAuditValue({ ...(event.metadata ?? {}) }) as Record<
      string,
      unknown
    >;
    if (event.auditStatus != null) payload.auditStatus = event.auditStatus;
    if (event.reason != null) payload.reason = sanitizeAuditValue(event.reason);
    if (event.attempt != null) payload.attempt = event.attempt;
    if (event.role != null) payload.role = sanitizeAuditValue(event.role);
    if (event.route != null) payload.route = sanitizeAuditValue(event.route);

    await db.transaction(async (tx) => {
      // One lock namespace per tenant. The lock is released automatically with
      // the transaction, including on failure.
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${tenantId}))`,
      );

      const previous = await tx
        .select({ hashChain: auditTrail.hashChain })
        .from(auditTrail)
        .where(eq(auditTrail.tenantId, tenantId))
        .orderBy(desc(auditTrail.id))
        .limit(1);
      const prevHash = previous[0]?.hashChain ?? "0".repeat(64);
      const hashChain = computeAuditHash(prevHash, {
        action,
        entityType,
        entityId,
        userId: actorId,
      });

      await tx.insert(auditTrail).values({
        tenantId,
        actorId,
        action,
        entityType,
        entityId,
        oldValue:
          event.oldValue === undefined
            ? null
            : (sanitizeAuditValue(event.oldValue) as never),
        newValue: (Object.keys(payload).length > 0
          ? sanitizeAuditValue(payload)
          : null) as never,
        ipAddress: event.ipAddress ?? null,
        correlationId: event.correlationId ?? null,
        hashChain,
      });
    });
  } catch {
    console.error("[audit] event write failed; details redacted");
  }
}
