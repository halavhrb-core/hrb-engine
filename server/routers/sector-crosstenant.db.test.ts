/**
 * Cross-tenant admission proof for the logistics sector routers.
 *
 * Every existing isolation test in this repository asserts against source text or
 * a helper's return value: `tenant-isolation.test.ts` checks the shape of a tenant
 * key, `inventory.tenant-isolation.test.ts` greps for procedure names. None of
 * them executes a query. That is why the legal-data admission gate could never be
 * opened — its stated exit condition is "reads and writes are filtered by
 * ctx.tenantId and covered by cross-tenant tests", and no test in the tree
 * actually proved a query is filtered.
 *
 * This file supplies that proof by running the routers against a real PostgreSQL
 * database with two tenants holding deliberately colliding data, then asserting
 * that each caller sees only its own rows and cannot reach across by id.
 *
 * It skips when DATABASE_URL is absent so the unit suite stays hermetic, and it
 * cleans up the rows it creates.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { sql } from "drizzle-orm";
import type { User } from "../../drizzle/schema";

const DB_URL = process.env.DATABASE_URL ?? "";
const RUN = DB_URL.startsWith("postgres");
const d = RUN ? describe : describe.skip;

const TENANT_A = "burq-ghaith";
const TENANT_B = "rival-logistics";

function callerFor(tenantId: string): { ctx: { user: User } } {
  // Only the fields the routers read: resolveTenantId consults tenantId, and the
  // enterprise gate consults role. Nothing here grants a permission the real
  // context would not.
  return {
    ctx: {
      user: {
        id: tenantId === TENANT_A ? 9_001 : 9_002,
        openId: `test:${tenantId}`,
        role: "admin",
        tenantId,
        status: "active",
      } as unknown as User,
    },
  };
}

let db: Awaited<ReturnType<typeof import("../db").getDb>>;
const created: { table: string; id: number }[] = [];

d("cross-tenant admission — logistics sector, real database", () => {
  beforeAll(async () => {
    const { getDb } = await import("../db");
    db = await getDb();
    if (!db) throw new Error("database unavailable");

    for (const t of [TENANT_A, TENANT_B]) {
      await db.execute(sql`
        INSERT INTO tenants (id, name, plan, is_active)
        VALUES (${t}, ${t}, 'full_platform', true)
        ON CONFLICT (id) DO NOTHING`);
    }

    // Colliding names on purpose: if a query leaks, the assertions below cannot
    // pass by accident on distinguishable data.
    for (const t of [TENANT_A, TENANT_B]) {
      const rows = await db.execute(sql`
        INSERT INTO customers (tenant_id, name, phone, status)
        VALUES (${t}, ${"عميل اختبار العزل"}, ${"0500000000"}, 'active')
        RETURNING id`);
      const id = Number((rows as unknown as { rows: { id: number }[] }).rows[0].id);
      created.push({ table: "customers", id });

      const sh = await db.execute(sql`
        INSERT INTO shipments (tenant_id, trackingnumber, customerid, status)
        VALUES (${t}, ${`ISO-${t.slice(0, 4)}-${Date.now().toString(36)}`}, ${id}, 'draft')
        RETURNING id`);
      created.push({ table: "shipments", id: Number((sh as unknown as { rows: { id: number }[] }).rows[0].id) });
    }
  }, 60_000);

  afterAll(async () => {
    if (!db) return;
    for (const { table, id } of created.reverse()) {
      await db.execute(sql`DELETE FROM ${sql.raw(table)} WHERE id = ${id}`);
    }
  }, 60_000);

  it("customers.list returns only the caller's tenant", async () => {
    const { customersRouter } = await import("./customers");
    const caller = customersRouter.createCaller(callerFor(TENANT_A).ctx as never);
    const res = await caller.list({ page: 1, limit: 100 });
    expect(res.data.length).toBeGreaterThan(0);
    for (const row of res.data) expect(row.tenantId).toBe(TENANT_A);
  }, 60_000);

  it("shipments.list returns only the caller's tenant", async () => {
    const { shipmentsRouter } = await import("./shipments");
    const caller = shipmentsRouter.createCaller(callerFor(TENANT_A).ctx as never);
    const res = await caller.list({ page: 1, limit: 100 });
    expect(res.data.length).toBeGreaterThan(0);
    for (const row of res.data) expect(row.tenantId).toBe(TENANT_A);
  }, 60_000);

  it("the row count each tenant sees excludes the other's rows", async () => {
    const { customersRouter } = await import("./customers");
    const a = await customersRouter.createCaller(callerFor(TENANT_A).ctx as never).list({ page: 1, limit: 100 });
    const b = await customersRouter.createCaller(callerFor(TENANT_B).ctx as never).list({ page: 1, limit: 100 });
    const idsA = new Set(a.data.map(r => r.id));
    for (const row of b.data) expect(idsA.has(row.id)).toBe(false);
  }, 60_000);

  it("shipments.get refuses another tenant's row by id", async () => {
    const { shipmentsRouter } = await import("./shipments");
    const b = await shipmentsRouter.createCaller(callerFor(TENANT_B).ctx as never).list({ page: 1, limit: 100 });
    expect(b.data.length).toBeGreaterThan(0);
    const foreignId = b.data[0].id;
    const asA = shipmentsRouter.createCaller(callerFor(TENANT_A).ctx as never);
    await expect(asA.get({ id: foreignId })).resolves.toBeNull();
  }, 60_000);

  it("shipments.create refuses a customer belonging to another tenant", async () => {
    const { customersRouter } = await import("./customers");
    const { shipmentsRouter } = await import("./shipments");
    const b = await customersRouter.createCaller(callerFor(TENANT_B).ctx as never).list({ page: 1, limit: 100 });
    const foreignCustomerId = b.data[0].id;
    const asA = shipmentsRouter.createCaller(callerFor(TENANT_A).ctx as never);
    await expect(
      asA.create({
        customerId: foreignCustomerId,
        originCity: "الرياض",
        destinationCity: "جدة",
      }),
    ).rejects.toThrow();
  }, 60_000);

  it("vehicles.list returns only the caller's tenant", async () => {
    const { vehiclesRouter } = await import("./vehicles");
    const a = await vehiclesRouter.createCaller(callerFor(TENANT_A).ctx as never).list({ page: 1, limit: 100 });
    const b = await vehiclesRouter.createCaller(callerFor(TENANT_B).ctx as never).list({ page: 1, limit: 100 });
    for (const row of a.data) expect(row.tenantId).toBe(TENANT_A);
    for (const row of b.data) expect(row.tenantId).toBe(TENANT_B);
    const idsA = new Set(a.data.map(r => r.id));
    for (const row of b.data) expect(idsA.has(row.id)).toBe(false);
  }, 60_000);

  it("drivers.list returns only the caller's tenant", async () => {
    const { driversRouter } = await import("./drivers");
    const a = await driversRouter.createCaller(callerFor(TENANT_A).ctx as never).list({ page: 1, limit: 100 });
    const b = await driversRouter.createCaller(callerFor(TENANT_B).ctx as never).list({ page: 1, limit: 100 });
    for (const row of a.data) expect(row.tenantId).toBe(TENANT_A);
    const idsA = new Set(a.data.map(r => r.id));
    for (const row of b.data) expect(idsA.has(row.id)).toBe(false);
  }, 60_000);

  it("trips.list returns only the caller's tenant", async () => {
    const { tripsRouter } = await import("./trips");
    const a = await tripsRouter.createCaller(callerFor(TENANT_A).ctx as never).list({ page: 1, limit: 100 });
    const b = await tripsRouter.createCaller(callerFor(TENANT_B).ctx as never).list({ page: 1, limit: 100 });
    for (const row of a.data) expect(row.tenantId).toBe(TENANT_A);
    const idsA = new Set(a.data.map(r => r.id));
    for (const row of b.data) expect(idsA.has(row.id)).toBe(false);
  }, 60_000);

  /**
   * The dashboard is the highest-risk surface for a counting leak: it publishes
   * aggregates, and an unscoped COUNT(*) discloses the size of another tenant's
   * operation without returning a single row of it. Inference is disclosure.
   */
  it("dashboard counts are scoped per tenant and never share a total", async () => {
    const { dashboardRouter } = await import("./dashboard");
    // kpis returns the flat counts; stats returns the status breakdown, whose
    // groups are null when the caller lacks the domain permission. The count is
    // what can leak, so the count is what is asserted.
    const a = await dashboardRouter.createCaller(callerFor(TENANT_A).ctx as never).kpis();
    const b = await dashboardRouter.createCaller(callerFor(TENANT_B).ctx as never).kpis();
    expect(typeof a.shipments).toBe("number");
    expect(typeof b.shipments).toBe("number");
    const { getDb } = await import("../db");
    const dbh = await getDb();
    const rows = await dbh!.execute(sql`SELECT tenant_id, count(*)::int AS n FROM shipments GROUP BY tenant_id`);
    const perTenant = new Map(
      (rows as unknown as { rows: { tenant_id: string; n: number }[] }).rows.map(r => [r.tenant_id, Number(r.n)]),
    );
    expect(a.shipments).toBe(perTenant.get(TENANT_A) ?? 0);
    expect(b.shipments).toBe(perTenant.get(TENANT_B) ?? 0);
  }, 60_000);

  it("a caller without a tenant is refused outright", async () => {
    const { customersRouter } = await import("./customers");
    const noTenant = {
      user: { id: 9_003, openId: "test:none", role: "admin", tenantId: "default", status: "active" } as unknown as User,
    };
    await expect(
      customersRouter.createCaller(noTenant as never).list({ page: 1, limit: 10 }),
    ).rejects.toThrow();
  }, 60_000);
});
