import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { User } from "../../drizzle/schema";

const DB_URL = process.env.DATABASE_URL ?? "";
const d = DB_URL.startsWith("postgres") ? describe : describe.skip;

const suffix = Date.now().toString(36);
const TENANT_A = `inv-move-a-${suffix}`;
const TENANT_B = `inv-move-b-${suffix}`;
let db: Awaited<ReturnType<typeof import("../db").getDb>>;
let partA = 0;
let partB = 0;

function context(tenantId: string, id: number) {
  return {
    user: {
      id,
      openId: `inventory-movement-test:${tenantId}`,
      role: "admin",
      tenantId,
      status: "active",
    } as unknown as User,
  };
}

async function admit(tenantId: string) {
  await db!.execute(sql`
    INSERT INTO tenants (id, name, plan, is_active, settings)
    VALUES (
      ${tenantId}, ${tenantId}, 'full_platform', true,
      '{"enabledModules":["inventory"]}'::jsonb
    )
    ON CONFLICT (id) DO UPDATE SET
      is_active = true,
      settings = EXCLUDED.settings
  `);
  await db!.execute(sql`
    INSERT INTO tenant_registrations (
      tenant_id, legal_name, verification_status, verified_at, verified_by
    )
    VALUES (${tenantId}, ${tenantId}, 'VERIFIED', NOW(), 'inventory-movement-test')
    ON CONFLICT (tenant_id) DO UPDATE SET
      verification_status = 'VERIFIED',
      verified_at = NOW(),
      verified_by = 'inventory-movement-test'
  `);
  await db!.execute(sql`
    INSERT INTO tenant_subscriptions (tenant_id, plan_code, status, activated_at)
    VALUES (${tenantId}, 'FULL_PLATFORM', 'ACTIVE', NOW())
    ON CONFLICT (tenant_id) DO UPDATE SET status = 'ACTIVE', activated_at = NOW()
  `);
  await db!.execute(sql`
    INSERT INTO legal_data_admissions (
      tenant_id, status, isolation_revision, privacy_notice_version,
      dpa_version, retention_policy_version, incident_response_version,
      data_residency_reviewed, cross_border_processing,
      approved_by, approved_at, evidence
    )
    VALUES (
      ${tenantId}, 'APPROVED', 'ISO-INVENTORY-MOVE-TEST', 'PN-TEST',
      'DPA-TEST', 'RET-TEST', 'IR-TEST', true, false,
      'inventory-movement-test', NOW(), '{}'::jsonb
    )
    ON CONFLICT (tenant_id) DO UPDATE SET
      status = 'APPROVED',
      isolation_revision = 'ISO-INVENTORY-MOVE-TEST',
      privacy_notice_version = 'PN-TEST',
      dpa_version = 'DPA-TEST',
      retention_policy_version = 'RET-TEST',
      incident_response_version = 'IR-TEST',
      data_residency_reviewed = true,
      cross_border_processing = false,
      approved_by = 'inventory-movement-test',
      approved_at = NOW()
  `);
}

d("inventory spare-part movement feed — PostgreSQL tenant isolation", () => {
  beforeAll(async () => {
    const { getDb } = await import("../db");
    db = await getDb();
    if (!db) throw new Error("database unavailable");

    await admit(TENANT_A);
    await admit(TENANT_B);

    const a = await db.execute(sql`
      INSERT INTO spare_parts (tenant_id, sku, name, quantity, sell_price, is_active)
      VALUES (${TENANT_A}, ${"MOVE-A-" + suffix}, 'قطعة حركة أ', 10, 100, true)
      RETURNING id
    `);
    partA = Number(a.rows[0]?.id);

    const b = await db.execute(sql`
      INSERT INTO spare_parts (tenant_id, sku, name, quantity, sell_price, is_active)
      VALUES (${TENANT_B}, ${"MOVE-B-" + suffix}, 'قطعة حركة ب', 20, 200, true)
      RETURNING id
    `);
    partB = Number(b.rows[0]?.id);

    await db.execute(sql`
      INSERT INTO spare_part_movements (
        tenant_id, part_id, movement_type, quantity,
        quantity_before, quantity_after, unit_cost,
        reference_number, notes
      )
      VALUES
        (${TENANT_A}, ${partA}, 'damage', 2, 10, 8, 20, ${"REF-A-" + suffix}, 'حركة أ'),
        (${TENANT_B}, ${partB}, 'purchase', 3, 20, 23, 30, ${"REF-B-" + suffix}, 'حركة ب')
    `);
  }, 60_000);

  afterAll(async () => {
    if (!db) return;
    for (const tenantId of [TENANT_A, TENANT_B]) {
      await db.execute(sql`DELETE FROM spare_part_movements WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM spare_parts WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM legal_data_admissions WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM tenant_subscriptions WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM tenant_registrations WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM tenants WHERE id = ${tenantId}`);
    }
  }, 60_000);

  it("returns only movements and part metadata from the caller tenant", async () => {
    const { inventoryRouter } = await import("./inventory");
    const a = inventoryRouter.createCaller(context(TENANT_A, 98_001) as never);
    const b = inventoryRouter.createCaller(context(TENANT_B, 98_002) as never);

    const feedA = await a.listSparePartMovements({ limit: 100, offset: 0 });
    const feedB = await b.listSparePartMovements({ limit: 100, offset: 0 });

    expect(feedA.movements.some((row: any) => Number(row.partId) === partA)).toBe(true);
    expect(feedA.movements.some((row: any) => Number(row.partId) === partB)).toBe(false);
    expect(feedB.movements.some((row: any) => Number(row.partId) === partB)).toBe(true);
    expect(feedB.movements.some((row: any) => Number(row.partId) === partA)).toBe(false);

    const own = feedA.movements.find((row: any) => Number(row.partId) === partA) as any;
    expect(own.partName).toBe("قطعة حركة أ");
    expect(own.referenceNumber).toBe("REF-A-" + suffix);
  }, 60_000);

  it("partId filtering cannot cross tenant boundaries", async () => {
    const { inventoryRouter } = await import("./inventory");
    const a = inventoryRouter.createCaller(context(TENANT_A, 98_001) as never);

    const foreign = await a.listSparePartMovements({
      partId: partB,
      limit: 100,
      offset: 0,
    });

    expect(foreign.movements).toEqual([]);
    expect(foreign.total).toBe(0);
  }, 60_000);
});
