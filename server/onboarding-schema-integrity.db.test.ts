import { randomUUID } from "node:crypto";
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

describeIfDb("onboarding schema tenant integrity", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const tenantA = `onboard-a-${suffix}`.slice(0, 63);
  const tenantB = `onboard-b-${suffix}`.slice(0, 63);
  let client: Client;
  let userA = 0;
  let userB = 0;

  beforeAll(async () => {
    client = new Client({ connectionString: databaseUrl });
    await client.connect();
    await client.query(
      "INSERT INTO tenants (id, name, plan, is_active) VALUES ($1, 'Onboarding A', 'starter', true), ($2, 'Onboarding B', 'starter', true)",
      [tenantA, tenantB],
    );
    const users = await client.query(
      `INSERT INTO users (openid, name, loginmethod, role, tenant_id, status)
       VALUES ($1, 'Admin A', 'test', 'admin', $2, 'active'),
              ($3, 'Admin B', 'test', 'admin', $4, 'active') RETURNING id, tenant_id`,
      [`admin-a-${suffix}`, tenantA, `admin-b-${suffix}`, tenantB],
    );
    userA = Number(users.rows.find((row) => row.tenant_id === tenantA)?.id);
    userB = Number(users.rows.find((row) => row.tenant_id === tenantB)?.id);
  });

  afterAll(async () => {
    if (!client) return;
    await client.query("DELETE FROM tenant_setup_progress WHERE tenant_id IN ($1, $2)", [tenantA, tenantB]);
    await client.query("DELETE FROM tenant_sector_template_configs WHERE tenant_id IN ($1, $2)", [tenantA, tenantB]);
    await client.query("DELETE FROM source_mirror_connections WHERE tenant_id IN ($1, $2)", [tenantA, tenantB]);
    await client.query("DELETE FROM users WHERE id IN ($1, $2)", [userA, userB]);
    await client.query("DELETE FROM tenants WHERE id IN ($1, $2)", [tenantA, tenantB]);
    await client.end();
  });

  it("rejects an onboarding record for a tenant that does not exist", async () => {
    await expectForeignKeyViolation(client.query(
      "INSERT INTO business_activation_journeys (tenant_id, created_by, updated_by) VALUES ($1, $2, $2)",
      [`missing-${suffix}`.slice(0, 63), userA],
    ));
  });

  it("rejects an actor from another tenant", async () => {
    await expectForeignKeyViolation(client.query(
      "INSERT INTO business_activation_journeys (tenant_id, created_by, updated_by) VALUES ($1, $2, $2)",
      [tenantA, userB],
    ));
  });

  it("persists one resumable ten-step plan per tenant without cross-tenant reads", async () => {
    for (const [tenantId, userId] of [[tenantA, userA], [tenantB, userB]] as const) {
      await client.query(
        `INSERT INTO tenant_sector_template_configs
          (tenant_id, template_id, composition, proposed_modules, applied_modules, role_template_keys, state, created_by, updated_by)
         VALUES ($1, 'SUPERMARKET_GROCERY', '{}'::jsonb, '[]'::jsonb, '[]'::jsonb, '[]'::jsonb, 'PROPOSED', $2, $2)`,
        [tenantId, userId],
      );
      const steps = ["BUSINESS_IDENTITY", "ACCOUNTING", "INVENTORY", "CUSTOMERS_SUPPLIERS", "USERS_EMPLOYEES", "POS_CASHIERS", "LICENSES_COMPLIANCE", "VEHICLES_GPS", "CAMERAS", "EXTERNAL_INTEGRATIONS"];
      for (const step of steps) {
        await client.query(
          `INSERT INTO tenant_setup_progress (tenant_id, step_code, state, updated_by)
           VALUES ($1, $2, 'NOT_STARTED', $3) ON CONFLICT (tenant_id, step_code) DO NOTHING`,
          [tenantId, step, userId],
        );
      }
    }
    const own = await client.query("SELECT count(*)::int AS count FROM tenant_setup_progress WHERE tenant_id = $1", [tenantA]);
    expect(Number(own.rows[0].count)).toBe(10);
    const duplicate = await client.query(
      `INSERT INTO tenant_setup_progress (tenant_id, step_code, state, updated_by)
       VALUES ($1, 'ACCOUNTING', 'NOT_STARTED', $2) ON CONFLICT (tenant_id, step_code) DO NOTHING RETURNING step_code`,
      [tenantA, userA],
    );
    expect(duplicate.rowCount).toBe(0);
  });

  it("rejects a source-mirror evidence reference owned by another tenant", async () => {
    const connectionId = randomUUID();
    await client.query(
      `INSERT INTO source_mirror_connections
        (connection_id, tenant_id, source_label, source_method, created_by)
       VALUES ($1, $2, 'Tenant B source', 'CSV', $3)`,
      [connectionId, tenantB, userB],
    );
    await expectForeignKeyViolation(client.query(
      `UPDATE tenant_setup_progress SET source_mirror_connection_id = $1
       WHERE tenant_id = $2 AND step_code = 'INVENTORY'`,
      [connectionId, tenantA],
    ));
  });
});
