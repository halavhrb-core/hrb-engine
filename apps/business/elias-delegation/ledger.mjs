import * as crypto from "node:crypto";
import { commitPlan } from "./policy.mjs";

// Server-only. Inject a pg Pool/Client, a deployment-pinned public key, and a
// trusted resolver that calls businessOwner(req) and reads the canonical
// source revision, no-progress counter and verified control-agent inventory.
// Never construct this context from the n8n output or request body.
export function postgresPlanner({ db, verifiedContext, publicKey }) {
  const agentOf = new Map([
    ["gmail.connection.read", "integrations"], ["drive.connection.read", "integrations"],
    ["build.verify", "platform-maintenance"], ["quality.review", "quality-review"],
    ["automation.review", "ai-automation"],
  ]);
  async function context(operation) {
    if (!publicKey || !agentOf.has(operation)) return null;
    const c = await verifiedContext();
    const u = c?.owner;
    if (c?.scope !== "business" || !Number.isSafeInteger(u?.id) || u.id <= 0 ||
        u.tenantId !== "platform" || u.role !== "admin" || u.isCron || u.status !== "active" ||
        typeof c.revision !== "string" || !/^[0-9a-f]{40}$/.test(c.revision) ||
        !Number.isSafeInteger(c.noProgress) || c.noProgress < 0 ||
        !Array.isArray(c.availableAgents) || !c.availableAgents.includes(agentOf.get(operation))) return null;
    return c;
  }

  async function reserve(operation, artifactSha256) {
    const c = await context(operation);
    if (!c || typeof artifactSha256 !== "string" || !/^[a-f0-9]{64}$/.test(artifactSha256))
      return { status: "DENIED" };
    if (c.noProgress >= 2) return { status: "STOPPED" };
    // Only the lease may rotate. A consumed request can never be reclaimed,
    // even after expiry or when two different application instances compete.
    const { rows } = await db.query(
      `INSERT INTO madar_elias_plan_ledger AS t
        (owner_id, source_revision, operation, artifact_sha256, request_id, lease_id, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,clock_timestamp() + interval '60 seconds')
       ON CONFLICT (owner_id, source_revision, operation, artifact_sha256)
       DO UPDATE SET lease_id = EXCLUDED.lease_id, lease_version = t.lease_version + 1,
                     expires_at = clock_timestamp() + interval '60 seconds'
         WHERE t.recorded_at IS NULL AND t.expires_at <= clock_timestamp()
       RETURNING request_id, lease_id, lease_version, expires_at`,
      [c.owner.id, c.revision, operation, artifactSha256, crypto.randomUUID(), crypto.randomUUID()]);
    if (!rows.length) return { status: "DUPLICATE" };
    const row = rows[0];
    const issuedAt = Date.now();
    const expiresAt = Math.min(row.expires_at.getTime(), issuedAt + 60000);
    if (expiresAt <= issuedAt) return { status: "BLOCKED_LEDGER" };
    return {
      status: "RESERVED", leaseVersion: row.lease_version,
      claims: {
        purpose: "madar.elias.plan.v1", scope: "business", principal: "active-platform-owner",
        coordinator: "coordinator", requestId: row.request_id, operation, artifactSha256,
        lease: { state: "RESERVED", id: row.lease_id }, approvalId: null,
        noProgress: c.noProgress, availableAgents: [agentOf.get(operation)], issuedAt, expiresAt,
      },
    };
  }

  async function commitPlanOnce(plan) {
    const c = await context(plan.operation);
    if (!c || c.noProgress >= 2 || agentOf.get(plan.operation) !== plan.agentId) return "BLOCKED";
    // The signed lease UUID fences the version. The UPDATE itself performs
    // compare-and-set with the database clock, scope and active owner.
    const args = [c.owner.id, c.revision, plan.operation, plan.artifactSha256,
      plan.requestId, plan.leaseId, plan.agentId];
    const identity = `owner_id=$1 AND source_revision=$2 AND operation=$3 AND artifact_sha256=$4
      AND request_id=$5 AND lease_id=$6 AND scope='business'`;
    const result = await db.query(
      `UPDATE madar_elias_plan_ledger SET agent_id=$7, recorded_at=clock_timestamp()
       WHERE ${identity} AND recorded_at IS NULL AND expires_at > clock_timestamp()
         AND to_timestamp($8::double precision / 1000) > clock_timestamp()
         AND to_timestamp($8::double precision / 1000) <= expires_at`,
      [...args, plan.expiresAt]);
    if (result.rowCount === 1) return "COMMITTED";
    const seen = await db.query(
      `SELECT 1 FROM madar_elias_plan_ledger WHERE ${identity}
        AND agent_id=$7 AND recorded_at IS NOT NULL`, args);
    return seen.rowCount === 1 ? "DUPLICATE" : "BLOCKED";
  }

  return Object.freeze({
    reserve,
    record: envelope => commitPlan(envelope, publicKey, crypto, { commitPlanOnce }),
  });
}
