import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { User } from "../../drizzle/schema";

const URL = process.env.DATABASE_URL ?? "";
const d = URL.startsWith("postgres") ? describe : describe.skip;
const TENANT = "integration-connect-test";
let db: Awaited<ReturnType<typeof import("../db").getDb>>;

function ctx(role: "admin" | "user", id: number): { user: User } {
  return {
    user: {
      id,
      openId: `integration-connect-${role}-${id}`,
      email: `integration-connect-${role}-${id}@acceptance.invalid`,
      name: "Integration synthetic operator",
      role,
      tenantId: TENANT,
      status: "active",
    } as User,
  };
}

d("integration connection requests — real PostgreSQL", () => {
  beforeAll(async () => {
    const { getDb } = await import("../db");
    db = await getDb();
    if (!db) throw new Error("database unavailable");
    await db.execute(sql`INSERT INTO tenants (id, name, plan, is_active, settings)
      VALUES (${TENANT}, 'Integration Connect Test', 'full_platform', true, '{"enabledModules":["integrations"]}'::jsonb)
      ON CONFLICT (id) DO UPDATE SET is_active = true`);
  });

  afterAll(async () => {
    if (!db) return;
    await db.execute(sql`DELETE FROM integration_registry WHERE tenant_id = ${TENANT}`);
    // audit_trail is append-only by policy; test evidence remains immutable.
    await db.execute(sql`DELETE FROM tenants WHERE id = ${TENANT}`);
  });

  it("rejects a non-admin before it can start a provider hand-off", async () => {
    const { integrationsRouter } = await import("./integrations");
    const caller = integrationsRouter.createCaller(ctx("user", 9841) as never);
    await expect(caller.beginConnection({ integrationId: "google_maps" })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("reports GPS and insurance as blocked before any provider verification", async () => {
    const { integrationsRouter } = await import("./integrations");
    const caller = integrationsRouter.createCaller(ctx("admin", 9842) as never);
    const center = await caller.connectionCenter();
    const gps = center.operationalReadiness.find(item => item.connector === "gps");
    const insurance = center.operationalReadiness.find(item => item.connector === "insurance");
    expect(gps?.canAcceptOperationalData).toBe(false);
    expect(gps?.canClaimLiveService).toBe(false);
    expect(insurance?.canAcceptOperationalData).toBe(false);
    expect(insurance?.canClaimLiveService).toBe(false);
    expect(JSON.stringify(center.operationalReadiness)).not.toMatch(/GPS_PROVIDER_URL|GPS_API_KEY|INSURANCE_API_KEY|INSURANCE_POLICY_ID/);
    expect(center.catalog.filter(item => item.sector === "RETAIL").map(item => item.id)).toEqual(expect.arrayContaining(["retail_pos_generic", "retail_erp_generic", "retail_nvr_onvif", "retail_iot_sensor", "retail_signed_export", "retail_custom_readonly"]));
    expect(center.catalog.filter(item => item.sector === "RETAIL").every(item => item.optionalForTenant)).toBe(true);
  });

  it("records an awaiting state rather than false active status or a secret", async () => {
    const { integrationsRouter } = await import("./integrations");
    const caller = integrationsRouter.createCaller(ctx("admin", 9842) as never);
    const result = await caller.beginConnection({ integrationId: "google_maps" });
    expect(result.state).toBe("AWAITING_AUTHORIZATION");
    expect(result.startUrl).toContain("console.cloud.google.com");
    expect(JSON.stringify(await caller.connectionCenter())).not.toMatch(/\"config\"|secret|token|password|api[_-]?key/i);

    const rows = await db!.execute(sql`SELECT status, is_enabled, config FROM integration_registry
      WHERE tenant_id = ${TENANT} AND integration_type = 'google_maps'`);
    expect(rows.rows).toHaveLength(1);
    const row = rows.rows[0] as { status: string; is_enabled: boolean; config: unknown };
    expect(row.status).toBe("AWAITING_AUTHORIZATION");
    expect(row.is_enabled).toBe(false);
    expect(JSON.stringify(row.config)).not.toMatch(/secret|token|password|api[_-]?key/i);
    await expect(caller.updateStatus({ id: 1, status: "ACTIVE" as never })).rejects.toThrow();
  });
});
