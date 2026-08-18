import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { sql } from "drizzle-orm";
import type { User } from "../../drizzle/schema";
import {
  approveSyntheticTenantForRealData,
  removeSyntheticTenantRealDataAdmission,
} from "../test/legalDataAdmissionFixture";

const URL = process.env.DATABASE_URL ?? "";
const d = URL.startsWith("postgres") ? describe : describe.skip;
const A = "ship-tenant-a", B = "ship-tenant-b";
let db: Awaited<ReturnType<typeof import("../db").getDb>>;
let customerA = 0;

function ctx(tenantId: string, id: number) {
  return {
    user: {
      id,
      openId: `ship-user-${id}`,
      email: `ship-${id}@acceptance.invalid`,
      role: "admin",
      tenantId,
      status: "active",
    } as unknown as User,
  };
}

d("shipments persistence and tenant boundary — real PostgreSQL", () => {
  beforeAll(async () => {
    const { getDb } = await import("../db");
    db = await getDb();
    if (!db) throw new Error("database unavailable");
    await db.execute(sql`
      INSERT INTO tenants (id,name,plan,is_active)
      VALUES (${A},'Shipment A','full_platform',true),(${B},'Shipment B','full_platform',true)
      ON CONFLICT (id) DO UPDATE SET plan='full_platform',is_active=true
    `);
    await approveSyntheticTenantForRealData(db, A);
    await approveSyntheticTenantForRealData(db, B);
    const c = await db.execute(sql`
      INSERT INTO customers (name,status,tenant_id)
      VALUES ('Customer A','active',${A}) RETURNING id
    `);
    customerA = Number((c.rows[0] as any).id);
  });

  afterAll(async () => {
    if (!db) return;
    await db.execute(sql`DELETE FROM shipments WHERE tenant_id IN (${A},${B})`);
    await db.execute(sql`DELETE FROM customers WHERE tenant_id IN (${A},${B})`);
    await removeSyntheticTenantRealDataAdmission(db, A);
    await removeSyntheticTenantRealDataAdmission(db, B);
    await db.execute(sql`DELETE FROM tenants WHERE id IN (${A},${B})`);
  });

  it("persists every structured field accepted by create", async () => {
    const { shipmentsRouter } = await import("./shipments");
    const a = shipmentsRouter.createCaller(ctx(A, 9301) as never);
    const out = await a.create({
      customerId: customerA,
      originCity: "Riyadh",
      originAddress: "King Fahd Rd",
      originLat: 24.713552,
      originLng: 46.675296,
      destinationCity: "Jeddah",
      destinationAddress: "Corniche Rd",
      destinationLat: 21.543333,
      destinationLng: 39.172778,
      cargoType: "general",
      cargoDescription: "Acceptance cargo",
      weightKg: 12.5,
      piecesCount: 3,
      declaredValue: 2500,
      price: 175,
      notes: "safe synthetic test",
    });
    const q = await db!.execute(sql`
      SELECT origin,destination,origin_city,origin_address,origin_lat,origin_lng,
             destination_city,destination_address,destination_lat,destination_lng,
             cargo_type,cargo_description,pieces_count,weight,value,insured_value,price
      FROM shipments WHERE id=${out.id} AND tenant_id=${A}
    `);
    const row = q.rows[0] as any;
    expect(row.origin).toBe("Riyadh");
    expect(row.destination).toBe("Jeddah");
    expect(row.origin_city).toBe("Riyadh");
    expect(row.origin_address).toBe("King Fahd Rd");
    expect(Number(row.origin_lat)).toBeCloseTo(24.713552, 6);
    expect(Number(row.origin_lng)).toBeCloseTo(46.675296, 6);
    expect(row.destination_city).toBe("Jeddah");
    expect(row.destination_address).toBe("Corniche Rd");
    expect(Number(row.destination_lat)).toBeCloseTo(21.543333, 6);
    expect(Number(row.destination_lng)).toBeCloseTo(39.172778, 6);
    expect(row.cargo_type).toBe("general");
    expect(row.cargo_description).toBe("Acceptance cargo");
    expect(row.pieces_count).toBe(3);
    expect(Number(row.weight)).toBe(12.5);
    expect(Number(row.value)).toBe(2500);
    expect(Number(row.insured_value)).toBe(2500);
    expect(Number(row.price)).toBe(175);
    const b = shipmentsRouter.createCaller(ctx(B, 9302) as never);
    expect(await b.get({ id: out.id })).toBeNull();
  });

  it("rejects using another tenant's customer", async () => {
    const { shipmentsRouter } = await import("./shipments");
    const b = shipmentsRouter.createCaller(ctx(B, 9302) as never);
    await expect(
      b.create({ customerId: customerA, originCity: "Riyadh", destinationCity: "Jeddah" }),
    ).rejects.toThrow();
  });
});
