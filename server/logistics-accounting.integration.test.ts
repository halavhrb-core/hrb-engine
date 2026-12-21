import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { User } from "../drizzle/schema";
import type { TrpcContext } from "./_core/context";
import { getDb } from "./db";
import { logisticsAccountingRouter } from "./routers/logisticsAccounting";

type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;
const databaseUrl = process.env.DATABASE_URL ?? "";
const suite = databaseUrl.startsWith("postgres") ? describe : describe.skip;

suite("logistics accounting — atomicity, idempotency and tenant isolation", () => {
  const suffix = randomUUID().slice(0, 8);
  const tenantA = `logistics-accounting-a-${suffix}`;
  const tenantB = `logistics-accounting-b-${suffix}`;
  let db: Database;
  let partA = 0;
  let partB = 0;
  let overflowPart = 0;
  let callerA: ReturnType<typeof logisticsAccountingRouter.createCaller>;
  let firstKey = "";

  function actor(id: number, tenantId: string): User {
    const now = new Date();
    return {
      id,
      openId: `logistics-accounting:${tenantId}`,
      name: tenantId,
      email: `${tenantId}@example.invalid`,
      loginMethod: "integration-test",
      role: "admin",
      tenantId,
      status: "active",
      createdAt: now,
      updatedAt: now,
      lastSignedIn: now,
      oauthProvider: null,
      oauthProviderId: null,
    } as unknown as User;
  }

  function context(user: User): TrpcContext {
    return {
      user,
      req: { protocol: "https", headers: {} } as TrpcContext["req"],
      res: { clearCookie: () => undefined } as unknown as TrpcContext["res"],
    };
  }

  beforeAll(async () => {
    if (!/test|verify|acceptance/.test(new URL(databaseUrl).pathname)) {
      throw new Error("Disposable database required");
    }
    const connection = await getDb();
    if (!connection) throw new Error("Disposable PostgreSQL unavailable");
    db = connection;

    for (const tenantId of [tenantA, tenantB]) {
      await db.execute(sql`
        INSERT INTO tenants(id,name,plan,is_active,settings)
        VALUES (
          ${tenantId},
          ${tenantId},
          'full_platform',
          true,
          '{"enterprise":{"enabledModules":["inventory"]}}'::jsonb
        )
      `);
      await db.execute(sql`
        INSERT INTO tenant_registrations
          (tenant_id,legal_name,verification_status,verified_at,verified_by,evidence)
        VALUES (${tenantId},${tenantId},'VERIFIED',now(),'integration-test','{}'::jsonb)
      `);
      await db.execute(sql`
        INSERT INTO tenant_subscriptions(tenant_id,status,activated_at)
        VALUES (${tenantId},'ACTIVE',now())
      `);
      await db.execute(sql`
        INSERT INTO legal_data_admissions
          (tenant_id,status,isolation_revision,privacy_notice_version,dpa_version,
           retention_policy_version,incident_response_version,data_residency_reviewed,
           cross_border_processing,approved_by,approved_at,evidence)
        VALUES (
          ${tenantId},'APPROVED','LOGISTICS-TEST','TEST','TEST','TEST','TEST',
          true,false,'integration-test',now(),'{}'::jsonb
        )
      `);
    }

    const a = await db.execute(sql`
      INSERT INTO spare_parts(tenant_id,sku,name,cost_price,quantity,is_active)
      VALUES (${tenantA},${`A-${suffix}`},'Tenant A Part',12.50,10,true)
      RETURNING id
    `);
    partA = Number(a.rows[0].id);
    const b = await db.execute(sql`
      INSERT INTO spare_parts(tenant_id,sku,name,cost_price,quantity,is_active)
      VALUES (${tenantB},${`B-${suffix}`},'Tenant B Part',15,9,true)
      RETURNING id
    `);
    partB = Number(b.rows[0].id);
    const overflow = await db.execute(sql`
      INSERT INTO spare_parts(tenant_id,sku,name,cost_price,quantity,is_active)
      VALUES (${tenantA},${`OVERFLOW-${suffix}`},'Overflow Part',9999999999.99,1000000,true)
      RETURNING id
    `);
    overflowPart = Number(overflow.rows[0].id);

    callerA = logisticsAccountingRouter.createCaller(context(actor(9801, tenantA)) as never);
  }, 60_000);

  afterAll(async () => {
    if (!db) return;
    for (const tenantId of [tenantA, tenantB]) {
      await db.execute(sql`
        DELETE FROM journal_lines
        WHERE entry_id IN (SELECT id FROM journal_entries WHERE tenant_id=${tenantId})
      `);
      await db.execute(sql`DELETE FROM spare_part_movements WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM journal_entries WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM spare_parts WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM legal_data_admissions WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM tenant_subscriptions WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM tenant_registrations WHERE tenant_id=${tenantId}`);
      await db.execute(sql`DELETE FROM tenants WHERE id=${tenantId}`);
    }
  }, 60_000);

  it("serializes two concurrent retries and creates one stock effect and one accounting draft", async () => {
    firstKey = randomUUID();
    const input = {
      partId: partA,
      quantity: 3,
      reason: "MAINTENANCE" as const,
      idempotencyKey: firstKey,
      notes: "isolated integration test",
    };
    const [a, b] = await Promise.all([
      callerA.processPartsTransaction(input),
      callerA.processPartsTransaction(input),
    ]);

    expect(a.journalEntry.id).toBe(b.journalEntry.id);
    expect([a.deduplicated, b.deduplicated].sort()).toEqual([false, true]);
    expect(a.journalEntry.status).toBe("DRAFT");

    const state = await db.execute(sql`
      SELECT
        (SELECT quantity FROM spare_parts WHERE tenant_id=${tenantA} AND id=${partA}) AS quantity,
        (SELECT quantity_before FROM spare_part_movements
          WHERE tenant_id=${tenantA} AND reference_number=${`LOG-${firstKey}`}) AS quantity_before,
        (SELECT quantity_after FROM spare_part_movements
          WHERE tenant_id=${tenantA} AND reference_number=${`LOG-${firstKey}`}) AS quantity_after,
        (SELECT count(*)::int FROM spare_part_movements
          WHERE tenant_id=${tenantA} AND reference_number=${`LOG-${firstKey}`}) AS movement_count,
        (SELECT count(*)::int FROM journal_entries
          WHERE tenant_id=${tenantA} AND reference=${`LOG-${firstKey}`}) AS entry_count,
        (SELECT count(*)::int FROM journal_lines
          WHERE entry_id=${a.journalEntry.id}) AS line_count
    `);
    expect(state.rows[0]).toMatchObject({
      quantity: 7,
      quantity_before: 10,
      quantity_after: 7,
      movement_count: 1,
      entry_count: 1,
      line_count: 2,
    });
  });

  it("rejects a changed request under the same idempotency key without another effect", async () => {
    await expect(callerA.processPartsTransaction({
      partId: partA,
      quantity: 2,
      reason: "MAINTENANCE",
      idempotencyKey: firstKey,
      notes: "isolated integration test",
    })).rejects.toMatchObject({ code: "CONFLICT" });

    const state = await db.execute(sql`
      SELECT quantity FROM spare_parts WHERE tenant_id=${tenantA} AND id=${partA}
    `);
    expect(Number(state.rows[0].quantity)).toBe(7);
  });

  it("cannot read or mutate a part owned by another tenant", async () => {
    await expect(callerA.processPartsTransaction({
      partId: partB,
      quantity: 1,
      reason: "DISPATCH",
      idempotencyKey: randomUUID(),
    })).rejects.toMatchObject({ code: "NOT_FOUND" });

    const state = await db.execute(sql`
      SELECT quantity FROM spare_parts WHERE tenant_id=${tenantB} AND id=${partB}
    `);
    expect(Number(state.rows[0].quantity)).toBe(9);
  });

  it("rolls the stock decrement back when the downstream journal write fails", async () => {
    const key = randomUUID();
    await expect(callerA.processPartsTransaction({
      partId: overflowPart,
      quantity: 1_000_000,
      reason: "DAMAGE",
      idempotencyKey: key,
    })).rejects.toBeDefined();

    const state = await db.execute(sql`
      SELECT
        (SELECT quantity FROM spare_parts WHERE tenant_id=${tenantA} AND id=${overflowPart}) AS quantity,
        (SELECT count(*)::int FROM spare_part_movements
          WHERE tenant_id=${tenantA} AND reference_number=${`LOG-${key}`}) AS movement_count,
        (SELECT count(*)::int FROM journal_entries
          WHERE tenant_id=${tenantA} AND reference=${`LOG-${key}`}) AS entry_count
    `);
    expect(state.rows[0]).toMatchObject({
      quantity: 1_000_000,
      movement_count: 0,
      entry_count: 0,
    });
  });
});
