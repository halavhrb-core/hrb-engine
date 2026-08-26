import { createHash, randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.DATABASE_URL;
const describeIfDb = databaseUrl ? describe : describe.skip;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

async function expectConstraint(operation: Promise<unknown>, expectedCode: string) {
  try {
    await operation;
    throw new Error("EXPECTED_CONSTRAINT_VIOLATION");
  } catch (error) {
    const candidate = error as { code?: unknown };
    expect(candidate.code).toBe(expectedCode);
  }
}

describeIfDb("flexible onboarding native PostgreSQL journey", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const tenantA = `flex-a-${suffix}`.slice(0, 63);
  const tenantB = `flex-b-${suffix}`.slice(0, 63);
  const batchA = `flex-batch-a-${suffix}`.slice(0, 96);
  const batchB = `flex-batch-b-${suffix}`.slice(0, 96);
  const batchCross = `flex-batch-cross-${suffix}`.slice(0, 96);
  const runA = randomUUID();
  const runB = randomUUID();
  const runCross = randomUUID();
  const passA = randomUUID();
  const passB = randomUUID();
  const manifestA = randomUUID();
  let client: Client;
  let userA = 0;
  let userB = 0;

  beforeAll(async () => {
    client = new Client({ connectionString: databaseUrl });
    await client.connect();
    await client.query(
      "INSERT INTO tenants (id, name, plan, is_active) VALUES ($1, 'Flexible A', 'starter', true), ($2, 'Flexible B', 'starter', true)",
      [tenantA, tenantB],
    );
    const users = await client.query(
      `INSERT INTO users (openid, name, loginmethod, role, tenant_id, status)
       VALUES ($1, 'Flexible A', 'test', 'admin', $2, 'active'),
              ($3, 'Flexible B', 'test', 'admin', $4, 'active') RETURNING id, tenant_id`,
      [`flex-a-${suffix}`, tenantA, `flex-b-${suffix}`, tenantB],
    );
    userA = Number(users.rows.find((row) => row.tenant_id === tenantA)?.id);
    userB = Number(users.rows.find((row) => row.tenant_id === tenantB)?.id);
    await client.query(
      `INSERT INTO intake_batches (batch_id, tenant_id, source_id, sector_code, status, expected_record_count, created_by)
       VALUES ($1, $2, 'synthetic-flex-a', 'SPARE_PARTS', 'DISCOVERED', 2, $3),
              ($4, $5, 'synthetic-flex-b', 'GROCERY', 'DISCOVERED', 2, $6),
              ($7, $2, 'synthetic-flex-cross', 'SPARE_PARTS', 'DISCOVERED', 1, $3)`,
      [batchA, tenantA, userA, batchB, tenantB, userB, batchCross],
    );
  });

  afterAll(async () => {
    if (!client) return;
    await client.query("DELETE FROM migration_manifest_chunks WHERE tenant_id IN ($1, $2)", [tenantA, tenantB]);
    await client.query("DELETE FROM migration_manifests WHERE tenant_id IN ($1, $2)", [tenantA, tenantB]);
    await client.query("DELETE FROM one_time_migration_passes WHERE tenant_id IN ($1, $2)", [tenantA, tenantB]);
    await client.query("DELETE FROM flexible_onboarding_runs WHERE tenant_id IN ($1, $2)", [tenantA, tenantB]);
    await client.query("DELETE FROM intake_audit_log WHERE tenant_id IN ($1, $2)", [tenantA, tenantB]);
    await client.query("DELETE FROM intake_reconciliation_runs WHERE tenant_id IN ($1, $2)", [tenantA, tenantB]);
    await client.query("DELETE FROM intake_batches WHERE tenant_id IN ($1, $2)", [tenantA, tenantB]);
    await client.query("DELETE FROM users WHERE id IN ($1, $2)", [userA, userB]);
    await client.query("DELETE FROM tenants WHERE id IN ($1, $2)", [tenantA, tenantB]);
    await client.end();
  });

  it("resumes a tenant-scoped migration run through pass, manifest and ordered chunks", async () => {
    await client.query(
      `INSERT INTO flexible_onboarding_runs (run_id, tenant_id, mode, sector_code, state, intake_batch_id, idempotency_key, created_by, updated_by)
       VALUES ($1, $2, 'SMART_MIGRATION_LAYER', 'SPARE_PARTS', 'STAGING', $3, $4, $5, $5),
              ($6, $7, 'SMART_MIGRATION_LAYER', 'GROCERY', 'STAGING', $8, $9, $10, $10),
              ($11, $2, 'SMART_MIGRATION_LAYER', 'SPARE_PARTS', 'STAGING', $12, $13, $5, $5)`,
      [runA, tenantA, batchA, hash(`run-a-${suffix}`), userA, runB, tenantB, batchB, hash(`run-b-${suffix}`), userB, runCross, batchCross, hash(`run-cross-${suffix}`)],
    );
    await client.query(
      `INSERT INTO one_time_migration_passes (pass_id, tenant_id, token_hash, token_hint, sector_code, expires_at, issued_by)
       VALUES ($1, $2, $3, 'PASS-A', 'SPARE_PARTS', now() + interval '15 minutes', $4),
              ($5, $6, $7, 'PASS-B', 'GROCERY', now() + interval '15 minutes', $8)`,
      [passA, tenantA, hash(`pass-a-${suffix}`), userA, passB, tenantB, hash(`pass-b-${suffix}`), userB],
    );
    await client.query(
      `INSERT INTO migration_manifests
       (manifest_id, tenant_id, pass_id, run_id, manifest_hash, source_label, source_type, expected_chunks, status)
       VALUES ($1, $2, $3, $4, $5, 'Synthetic parts export', 'LOCAL_IMPORTER', 2, 'UPLOADING')`,
      [manifestA, tenantA, passA, runA, hash(`manifest-a-${suffix}`)],
    );
    await client.query(
      `INSERT INTO migration_manifest_chunks (tenant_id, manifest_id, chunk_ordinal, chunk_hash, record_count, state)
       VALUES ($1, $2, 1, $3, 2, 'ACCEPTED'), ($1, $2, 2, $4, 1, 'STAGED')`,
      [tenantA, manifestA, hash(`chunk-1-${suffix}`), hash(`chunk-2-${suffix}`)],
    );
    await client.query(
      `UPDATE migration_manifests SET last_accepted_chunk=2, status='STAGED' WHERE tenant_id=$1 AND manifest_id=$2`,
      [tenantA, manifestA],
    );
    const checkpoint = await client.query(
      "SELECT last_accepted_chunk, status FROM migration_manifests WHERE tenant_id=$1 AND manifest_id=$2",
      [tenantA, manifestA],
    );
    expect(checkpoint.rows).toEqual([{ last_accepted_chunk: 2, status: "STAGED" }]);
    await expectConstraint(client.query(
      `INSERT INTO migration_manifest_chunks (tenant_id, manifest_id, chunk_ordinal, chunk_hash, record_count)
       VALUES ($1, $2, 2, $3, 1)`,
      [tenantA, manifestA, hash(`chunk-duplicate-${suffix}`)],
    ), "23505");
  });

  it("rejects a cross-tenant pass/run reference and records reconciliation before scoped rollback", async () => {
    await expectConstraint(client.query(
      `INSERT INTO migration_manifests
       (manifest_id, tenant_id, pass_id, run_id, manifest_hash, source_label, source_type, expected_chunks)
       VALUES ($1, $2, $3, $4, $5, 'Invalid cross tenant', 'LOCAL_IMPORTER', 1)`,
      [randomUUID(), tenantA, passB, runCross, hash(`cross-${suffix}`)],
    ), "23503");
    await client.query(
      `INSERT INTO intake_reconciliation_runs (reconciliation_id, tenant_id, batch_id, source_count, valid_count, target_count, status, created_by)
       VALUES ($1, $2, $3, 3, 3, 3, 'PASS', $4)`,
      [`flex-reconcile-${suffix}`.slice(0, 96), tenantA, batchA, userA],
    );
    await client.query(
      `UPDATE flexible_onboarding_runs SET state='ROLLED_BACK', updated_by=$1 WHERE tenant_id=$2 AND run_id=$3`,
      [userA, tenantA, runA],
    );
    const state = await client.query(
      "SELECT state FROM flexible_onboarding_runs WHERE tenant_id=$1 AND run_id=$2",
      [tenantA, runA],
    );
    expect(state.rows).toEqual([{ state: "ROLLED_BACK" }]);
    const tenantBVisibility = await client.query(
      "SELECT count(*)::int AS count FROM flexible_onboarding_runs WHERE tenant_id=$1 AND run_id=$2",
      [tenantB, runA],
    );
    expect(tenantBVisibility.rows).toEqual([{ count: 0 }]);
  });
});
