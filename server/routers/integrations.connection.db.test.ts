import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { User } from "../../drizzle/schema";

const URL = process.env.DATABASE_URL ?? "";
const d = URL.startsWith("postgres") ? describe : describe.skip;
const suffix = Date.now().toString(36);
const TENANT_A = `integration-a-${suffix}`;
const TENANT_B = `integration-b-${suffix}`;
let db: Awaited<ReturnType<typeof import("../db").getDb>>;

function ctx(tenantId: string, role: "admin" | "user", id: number): { user: User } {
  return {
    user: {
      id,
      openId: `integration-connect-${tenantId}-${role}-${id}`,
      email: `integration-connect-${id}@acceptance.invalid`,
      name: "Integration synthetic operator",
      role,
      tenantId,
      status: "active",
    } as User,
  };
}

async function admit(tenantId: string) {
  await db!.execute(sql`
    INSERT INTO tenants (id, name, plan, is_active, settings)
    VALUES (
      ${tenantId}, ${tenantId}, 'full_platform', true,
      '{"enabledModules":["integrations"]}'::jsonb
    )
    ON CONFLICT (id) DO UPDATE SET
      is_active = true,
      settings = EXCLUDED.settings
  `);
  await db!.execute(sql`
    INSERT INTO tenant_registrations (
      tenant_id, legal_name, verification_status, verified_at, verified_by
    )
    VALUES (${tenantId}, ${tenantId}, 'VERIFIED', NOW(), 'integration-isolation-test')
    ON CONFLICT (tenant_id) DO UPDATE SET
      verification_status = 'VERIFIED',
      verified_at = NOW(),
      verified_by = 'integration-isolation-test'
  `);
  await db!.execute(sql`
    INSERT INTO tenant_subscriptions (tenant_id, plan_code, status, activated_at)
    VALUES (${tenantId}, 'FULL_PLATFORM', 'ACTIVE', NOW())
    ON CONFLICT (tenant_id) DO UPDATE SET
      status = 'ACTIVE',
      activated_at = NOW()
  `);
  await db!.execute(sql`
    INSERT INTO legal_data_admissions (
      tenant_id, status, isolation_revision, privacy_notice_version,
      dpa_version, retention_policy_version, incident_response_version,
      data_residency_reviewed, cross_border_processing,
      approved_by, approved_at, evidence
    )
    VALUES (
      ${tenantId}, 'APPROVED', 'ISO-INTEGRATION-TEST', 'PN-TEST',
      'DPA-TEST', 'RET-TEST', 'IR-TEST', true, false,
      'integration-isolation-test', NOW(), '{}'::jsonb
    )
    ON CONFLICT (tenant_id) DO UPDATE SET
      status = 'APPROVED',
      isolation_revision = 'ISO-INTEGRATION-TEST',
      privacy_notice_version = 'PN-TEST',
      dpa_version = 'DPA-TEST',
      retention_policy_version = 'RET-TEST',
      incident_response_version = 'IR-TEST',
      data_residency_reviewed = true,
      cross_border_processing = false,
      approved_by = 'integration-isolation-test',
      approved_at = NOW()
  `);
}

d("integration control center — real PostgreSQL tenant isolation", () => {
  beforeAll(async () => {
    const { getDb } = await import("../db");
    db = await getDb();
    if (!db) throw new Error("database unavailable");
    await admit(TENANT_A);
    await admit(TENANT_B);
  }, 60_000);

  afterAll(async () => {
    if (!db) return;
    for (const tenantId of [TENANT_A, TENANT_B]) {
      await db.execute(sql`DELETE FROM api_keys WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM integration_registry WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM legal_data_admissions WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM tenant_subscriptions WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM tenant_registrations WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM tenants WHERE id = ${tenantId}`);
    }
  }, 60_000);

  it("rejects a non-admin before it can start a provider hand-off", async () => {
    const { integrationsRouter } = await import("./integrations");
    const caller = integrationsRouter.createCaller(ctx(TENANT_A, "user", 98_411) as never);
    await expect(caller.beginConnection({ integrationId: "google_maps" })).rejects.toThrow(/مدير المؤسسة|الصلاحية المطلوبة/g);
  });

  it("reports GPS and insurance as blocked before any provider verification", async () => {
    const { integrationsRouter } = await import("./integrations");
    const caller = integrationsRouter.createCaller(ctx(TENANT_A, "admin", 98_412) as never);
    const center = await caller.connectionCenter();
    const gps = center.operationalReadiness.find(item => item.connector === "gps");
    const insurance = center.operationalReadiness.find(item => item.connector === "insurance");
    expect(gps?.canAcceptOperationalData).toBe(false);
    expect(gps?.canClaimLiveService).toBe(false);
    expect(insurance?.canAcceptOperationalData).toBe(false);
    expect(insurance?.canClaimLiveService).toBe(false);
    expect(center.catalog.filter(item => item.sector === "RETAIL").map(item => item.id)).toEqual(expect.arrayContaining(["retail_pos_generic", "retail_erp_generic", "retail_nvr_onvif", "retail_iot_sensor", "retail_signed_export", "retail_custom_readonly"]));
    expect(center.catalog.filter(item => item.sector === "RETAIL").every(item => item.optionalForTenant)).toBe(true);
    expect(JSON.stringify(center.operationalReadiness)).not.toMatch(/GPS_PROVIDER_URL|GPS_API_KEY|INSURANCE_API_KEY|INSURANCE_POLICY_ID/);
  });

  it("keeps connection requests scoped to each tenant", async () => {
    const { integrationsRouter } = await import("./integrations");
    const a = integrationsRouter.createCaller(ctx(TENANT_A, "admin", 98_412) as never);
    const b = integrationsRouter.createCaller(ctx(TENANT_B, "admin", 98_413) as never);

    const startedA = await a.beginConnection({ integrationId: "google_maps" });
    const startedB = await b.beginConnection({ integrationId: "google_maps" });
    expect(startedA.state).toBe("AWAITING_AUTHORIZATION");
    expect(startedB.state).toBe("AWAITING_AUTHORIZATION");
    expect(startedA.startUrl).toContain("console.cloud.google.com");

    const centerA = await a.connectionCenter();
    const centerB = await b.connectionCenter();
    expect(centerA.connections.every(row => row.tenant_id === TENANT_A)).toBe(true);
    expect(centerB.connections.every(row => row.tenant_id === TENANT_B)).toBe(true);
    expect(JSON.stringify(centerA)).not.toMatch(/"config"|secret|token|password|api[_-]?key/i);
  }, 60_000);

  it("cannot update another tenant integration row by id", async () => {
    const { integrationsRouter } = await import("./integrations");
    const a = integrationsRouter.createCaller(ctx(TENANT_A, "admin", 98_412) as never);
    const rows = await db!.execute(sql`
      SELECT id, status FROM integration_registry
      WHERE tenant_id = ${TENANT_B} AND integration_type = 'google_maps'
      LIMIT 1
    `);
    const foreignId = Number(rows.rows[0]?.id);
    expect(foreignId).toBeGreaterThan(0);

    await expect(a.updateStatus({ id: foreignId, status: "DISABLED" })).rejects.toThrow(
      /المؤسسة الحالية/,
    );

    const unchanged = await db!.execute(sql`
      SELECT status FROM integration_registry WHERE id = ${foreignId}
    `);
    expect(unchanged.rows[0]?.status).toBe("AWAITING_AUTHORIZATION");
  }, 60_000);

  it("keeps API-key management admin-only and tenant-scoped", async () => {
    const { integrationsRouter } = await import("./integrations");
    const userA = integrationsRouter.createCaller(ctx(TENANT_A, "user", 98_411) as never);
    const adminA = integrationsRouter.createCaller(ctx(TENANT_A, "admin", 98_412) as never);
    const adminB = integrationsRouter.createCaller(ctx(TENANT_B, "admin", 98_413) as never);

    await expect(userA.listApiKeys()).rejects.toThrow(/مدير المؤسسة|الصلاحية المطلوبة/g);
    await expect(userA.createApiKey({ name: "مفتاح غير مسموح" })).rejects.toThrow(/مدير المؤسسة|الصلاحية المطلوبة/g);

    const created = await adminA.createApiKey({
      name: "مفتاح اختبار العزل",
      scopes: ["integrations:read"],
      rateLimit: 100,
    });
    expect(created.key).toMatch(/^hrb_/);

    const listA = await adminA.listApiKeys();
    const listB = await adminB.listApiKeys();
    expect(listA.some(row => row.id === created.id)).toBe(true);
    expect(listB.some(row => row.id === created.id)).toBe(false);
    expect(JSON.stringify(listA)).not.toContain(created.key);

    await expect(adminB.revokeApiKey({ id: created.id })).rejects.toThrow(/المؤسسة الحالية/);
    const stillActive = await db!.execute(sql`
      SELECT is_active FROM api_keys WHERE id = ${created.id}
    `);
    expect(stillActive.rows[0]?.is_active).toBe(true);

    await expect(adminA.revokeApiKey({ id: created.id })).resolves.toEqual({ success: true });
  }, 60_000);
});