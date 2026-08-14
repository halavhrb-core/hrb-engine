// ════════════════════════════════════════════════════════════════════════════
// Audit recording
//
// server/auth/otp.ts, rbac.ts and router.ts each wrote to an `auditLogs` table
// from the legacy generation, using field names that table had: metadata,
// auditStatus, reason, attempt, role, route, userId. None of those columns exist
// on the deployed table.
//
// The deployed table, audit_trail, is structurally the better of the two: tenant_id
// is NOT NULL and indexed, old_value and new_value are jsonb rather than flat
// text, and there is a correlation_id for tracing a request across services. What
// it does not have is the legacy field names.
//
// Rather than editing eight call sites to a new shape — and leaving the next
// schema change to be chased through eight places again — writes go through this
// one function. The legacy-shaped extras are folded into new_value as jsonb, so
// nothing is dropped: the rate limiter's auditStatus 'blocked', the failed
// attempt number, and the role and route from the permission layer all remain
// queryable with PostgreSQL's jsonb operators.
//
// Not dropping them matters beyond tidiness. Under the Personal Data Protection
// Law the audit trail is evidence, and discarding a field to satisfy a naming
// mismatch discards evidence.
// ════════════════════════════════════════════════════════════════════════════

import { getDb } from "../db";
import { auditTrail } from "../../drizzle/schema";

export interface AuditEvent {
  /** What happened, e.g. "otp_requested", "login_succeeded", "permission_denied". */
  action: string;
  /** What it happened to, e.g. "otp", "user", "shipment". */
  entityType?: string | null;
  /** Identifier of the affected record, where there is one. */
  entityId?: string | number | null;
  /** The acting user. Maps to audit_trail.actor_id. */
  userId?: string | number | null;
  /**
   * Owning organisation. Defaults to 'default' rather than throwing: an audit
   * write must never be the reason a security-relevant event goes unrecorded,
   * and some events (an OTP request, a failed login) occur before any tenant is
   * known.
   */
  tenantId?: string | null;
  ipAddress?: string | null;
  correlationId?: string | null;
  /** State before the change, for updates. */
  oldValue?: unknown;
  /**
   * Everything else worth keeping. Legacy callers pass metadata, auditStatus,
   * reason, attempt, role and route; all are preserved here as jsonb.
   */
  metadata?: Record<string, unknown> | null;
  /** "success" | "failure" | "blocked" | "denied" — kept inside new_value. */
  auditStatus?: string | null;
  reason?: string | null;
  attempt?: number | null;
  role?: string | null;
  route?: string | null;
}

/**
 * Writes one audit row.
 *
 * Deliberately does not throw. An audit write that fails must not abort the
 * operation being audited, or a database hiccup during a login attempt would
 * turn into a failed login. Failures are reported to stderr so they surface in
 * logs without changing control flow.
 */
export async function recordAuditEvent(event: AuditEvent): Promise<void> {
  try {
    const db = await getDb();
    if (!db) return;

    // Fold the legacy-shaped extras into a single jsonb payload, omitting keys
    // the caller did not set so the stored object stays readable.
    const payload: Record<string, unknown> = { ...(event.metadata ?? {}) };
    if (event.auditStatus != null) payload.auditStatus = event.auditStatus;
    if (event.reason != null) payload.reason = event.reason;
    if (event.attempt != null) payload.attempt = event.attempt;
    if (event.role != null) payload.role = event.role;
    if (event.route != null) payload.route = event.route;

    await db.insert(auditTrail).values({
      tenantId: event.tenantId ?? "default",
      actorId: event.userId == null ? null : String(event.userId),
      action: event.action,
      entityType: event.entityType ?? null,
      entityId: event.entityId == null ? null : String(event.entityId),
      oldValue: event.oldValue === undefined ? null : (event.oldValue as never),
      newValue: (Object.keys(payload).length > 0 ? payload : null) as never,
      ipAddress: event.ipAddress ?? null,
      correlationId: event.correlationId ?? null,
    });
  } catch (error) {
    console.error(
      `[audit] failed to record "${event.action}":`,
      error instanceof Error ? error.message : error,
    );
  }
}
