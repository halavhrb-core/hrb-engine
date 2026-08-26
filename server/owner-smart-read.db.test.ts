import { createHash, randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.DATABASE_URL;
const describeIfDb = databaseUrl ? describe : describe.skip;

async function expectForeignKeyViolation(operation: Promise<unknown>) {
  try {
    await operation;
    throw new Error("EXPECTED_FOREIGN_KEY_VIOLATION");
  } catch (error) {
    const candidate = error as { code?: unknown; message?: unknown };
    expect(String(candidate.message ?? error)).toMatch(/foreign key|violates.*constraint|insert or update/i);
    if (candidate.code !== undefined) expect(candidate.code).toBe("23503");
  }
}

const tokenHash = (value: string) => createHash("sha256").update(value).digest("hex");

describeIfDb("owner smart-read native PostgreSQL contract", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const tenantA = `smart-read-a-${suffix}`.slice(0, 63);
  const tenantB = `smart-read-b-${suffix}`.slice(0, 63);
  const connectionA = randomUUID();
  const connectionB = randomUUID();
  const handoffA = randomUUID();
  let client: Client;
  let userA = 0;
  let userB = 0;

  beforeAll(async () => {
    client = new Client({ connectionString: databaseUrl });
    await client.connect();
    await client.query(
      "INSERT INTO tenants (id, name, plan, is_active) VALUES ($1, 'Smart Read A', 'starter', true), ($2, 'Smart Read B', 'starter', true)",
      [tenantA, tenantB],
    );
    const users = await client.query(
      `INSERT INTO users (openid, name, loginmethod, role, tenant_id, status)
       VALUES ($1, 'Smart admin A', 'test', 'admin', $2, 'active'),
              ($3, 'Smart admin B', 'test', 'admin', $4, 'active') RETURNING id, tenant_id`,
      [`smart-a-${suffix}`, tenantA, `smart-b-${suffix}`, tenantB],
    );
    userA = Number(users.rows.find((row) => row.tenant_id === tenantA)?.id);
    userB = Number(users.rows.find((row) => row.tenant_id === tenantB)?.id);
    await client.query(
      `INSERT INTO source_mirror_connections (connection_id, tenant_id, source_label, source_method, created_by)
       VALUES ($1, $2, 'Synthetic inventory source A', 'CSV', $3),
              ($4, $5, 'Synthetic inventory source B', 'CSV', $6)`,
      [connectionA, tenantA, userA, connectionB, tenantB, userB],
    );
  });

  afterAll(async () => {
    if (!client) return;
    await client.query("DELETE FROM owner_source_handoff_events WHERE tenant_id IN ($1, $2)", [tenantA, tenantB]);
    await client.query("DELETE FROM owner_source_handoffs WHERE tenant_id IN ($1, $2)", [tenantA, tenantB]);
    await client.query("DELETE FROM source_mirror_connections WHERE tenant_id IN ($1, $2)", [tenantA, tenantB]);
    await client.query("DELETE FROM users WHERE id IN ($1, $2)", [userA, userB]);
    await client.query("DELETE FROM tenants WHERE id IN ($1, $2)", [tenantA, tenantB]);
    await client.end();
  });

  it("creates the tenant-qualified unique targets required by both composite foreign keys", async () => {
    const indexes = await client.query(
      `SELECT indexname FROM pg_indexes
       WHERE schemaname='public' AND indexname IN
       ('source_mirror_connections_tenant_connection_uq', 'owner_source_handoffs_tenant_handoff_uq')`,
    );
    expect(indexes.rows.map((row) => row.indexname).sort()).toEqual([
      "owner_source_handoffs_tenant_handoff_uq",
      "source_mirror_connections_tenant_connection_uq",
    ]);
  });

  it("enforces source ownership, one-time token uniqueness and bounded handoff states", async () => {
    await client.query(
      `INSERT INTO owner_source_handoffs
       (handoff_id, tenant_id, connection_id, short_code, token_hash, requested_domains, expires_at, issued_by)
       VALUES ($1, $2, $3, 'SYN-A-${suffix}', $4, '["INVENTORY"]'::jsonb, now() + interval '15 minutes', $5)`,
      [handoffA, tenantA, connectionA, tokenHash(`token-a-${suffix}`), userA],
    );
    await expectForeignKeyViolation(client.query(
      `INSERT INTO owner_source_handoffs
       (handoff_id, tenant_id, connection_id, short_code, token_hash, requested_domains, expires_at, issued_by)
       VALUES ($1, $2, $3, 'SYN-CROSS-${suffix}', $4, '["INVENTORY"]'::jsonb, now() + interval '15 minutes', $5)`,
      [randomUUID(), tenantA, connectionB, tokenHash(`token-cross-${suffix}`), userA],
    ));
    await client.query(
      `INSERT INTO owner_source_handoff_events (tenant_id, handoff_id, connection_id, action, actor_id)
       VALUES ($1, $2, $3, 'ISSUED', $4)`,
      [tenantA, handoffA, connectionA, userA],
    );
    await client.query(
      `UPDATE owner_source_handoffs
       SET status='CONSUMED', consumed_at=now(), consumed_by=$1, updated_at=now()
       WHERE tenant_id=$2 AND handoff_id=$3 AND status='ACTIVE'`,
      [userA, tenantA, handoffA],
    );
    const consumed = await client.query(
      "SELECT status, consumed_by FROM owner_source_handoffs WHERE tenant_id=$1 AND handoff_id=$2",
      [tenantA, handoffA],
    );
    expect(consumed.rows).toEqual([{ status: "CONSUMED", consumed_by: userA }]);
  });

  it("rejects a handoff event that attempts to cross tenant boundaries", async () => {
    await expectForeignKeyViolation(client.query(
      `INSERT INTO owner_source_handoff_events (tenant_id, handoff_id, connection_id, action, actor_id)
       VALUES ($1, $2, $3, 'VIEWED', $4)`,
      [tenantB, handoffA, connectionB, userB],
    ));
  });
});
