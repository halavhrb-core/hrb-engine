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

let TENANT_A = "";
let TENANT_B = "";

function callerFor(tenantId: string): { ctx: { user: User } } {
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

d("cross-tenant admission — logistics sector, real database", () => {
  beforeAll(async () => {
    const { getDb } = await import("../db");
    db = await getDb();
    if (!db) throw new Error("database unavailable");

    const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    TENANT_A = `sector-a-${suffix}`.slice(0, 63);
    TENANT_B = `sector-b-${suffix}`.slice(0, 63);

    // Package activation is intentionally sourced from tenants.settings, the same
    // registry used by modules.current and assertEnterpriseAccess. A plan label by
    // itself must never grant a capability. Both test tenants receive the exact
    // same entitlement so every assertion below measures tenant isolation only.
    for (const t of [TENANT_A, TENANT_B]) {
      await db.execute(sql`
        INSERT INTO tenants (id, name, plan, is_active, settings)
        VALUES (
          ${t}, ${t}, 'full_platform', true,
          '{"enabledModules":["dashboard","logistics","hr","inventory","accounting"]}'::jsonb
        )
      `);
    }

    for (const t of [TENANT_A, TENANT_B]) {
      const rows = await db.execute(sql`
        INSERT INTO customers (tenant_id, name, phone, status)
        VALUES (${t}, ${"عميل اختبار العزل"}, ${"0500000000"}, 'active')
        RETURNING id`);
      const id = Number((rows as unknown as { rows: { id: number }[] }).rows[0].id);

      const sh = await db.execute(sql`
        INSERT INTO shipments (tenant_id, trackingnumber, customerid, status)
        VALUES (${t}, ${`ISO-${t.slice(0, 4)}-${Date.now().toString(36)}`}, ${id}, 'draft')
        RETURNING id`);
      const employee = await db.execute(sql`
        INSERT INTO employees (tenant_id, employee_no, name, role, status)
        VALUES (${t}, ${`EMP-${t}-${Date.now().toString(36)}`}, 'موظف عزل متطابق', 'accountant', 'active')
        RETURNING id
      `);
      expect(employee.rows).toHaveLength(1);

      const part = await db.execute(sql`
        INSERT INTO spare_parts (tenant_id, sku, name, category, quantity, is_active)
        VALUES (${t}, ${`ISO-PART-${t}-${Date.now().toString(36)}`}, 'قطعة عزل متطابقة', 'isolation', 7, true)
        RETURNING id
      `);
      expect(part.rows).toHaveLength(1);

      const invoice = await db.execute(sql`
        INSERT INTO invoices (tenant_id, invoicenumber, customerid, amount, tax, status)
        VALUES (${t}, ${`ISO-${t === TENANT_A ? "A" : "B"}-${Date.now().toString(36)}`}, ${id}, 115, 15, 'draft')
        RETURNING id
      `);
      expect(invoice.rows).toHaveLength(1);
    }
  }, 60_000);

  afterAll(async () => {
    if (!db || !TENANT_A || !TENANT_B) return;
    await db.execute(sql`DELETE FROM invoices WHERE tenant_id IN (${TENANT_A}, ${TENANT_B})`);
    await db.execute(sql`DELETE FROM spare_parts WHERE tenant_id IN (${TENANT_A}, ${TENANT_B})`);
    await db.execute(sql`DELETE FROM employees WHERE tenant_id IN (${TENANT_A}, ${TENANT_B})`);
    await db.execute(sql`DELETE FROM shipments WHERE tenant_id IN (${TENANT_A}, ${TENANT_B})`);
    await db.execute(sql`DELETE FROM customers WHERE tenant_id IN (${TENANT_A}, ${TENANT_B})`);
    await db.execute(sql`DELETE FROM tenants WHERE id IN (${TENANT_A}, ${TENANT_B})`);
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
    await expect(asA.create({ customerId: foreignCustomerId, originCity: "الرياض", destinationCity: "جدة" })).rejects.toThrow();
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

  it("dashboard counts are scoped per tenant and never share a total", async () => {
    const { dashboardRouter } = await import("./dashboard");
    const a = await dashboardRouter.createCaller(callerFor(TENANT_A).ctx as never).kpis();
    const b = await dashboardRouter.createCaller(callerFor(TENANT_B).ctx as never).kpis();
    expect(typeof a.shipments).toBe("number");
    expect(typeof b.shipments).toBe("number");
    const { getDb } = await import("../db");
    const dbh = await getDb();
    const rows = await dbh!.execute(sql`SELECT tenant_id, count(*)::int AS n FROM shipments GROUP BY tenant_id`);
    const perTenant = new Map((rows as unknown as { rows: { tenant_id: string; n: number }[] }).rows.map(r => [r.tenant_id, Number(r.n)]));
    expect(a.shipments).toBe(perTenant.get(TENANT_A) ?? 0);
    expect(b.shipments).toBe(perTenant.get(TENANT_B) ?? 0);
  }, 60_000);

  it("proves legacy HR, spare-parts and invoice queries while their public paths remain closed", async () => {
    const {
      appRouter,
      listEmployeesForTenant,
      listSparePartsForTenant,
      listInvoicesForTenant,
    } = await import("../routers");

    const [employeesA, employeesB, partsA, partsB, invoicesA, invoicesB] = await Promise.all([
      listEmployeesForTenant(TENANT_A, { page: 1, limit: 100, search: "متطابق", role: "" }),
      listEmployeesForTenant(TENANT_B, { page: 1, limit: 100, search: "متطابق", role: "" }),
      listSparePartsForTenant(TENANT_A, { page: 1, limit: 100, search: "متطابق" }),
      listSparePartsForTenant(TENANT_B, { page: 1, limit: 100, search: "متطابق" }),
      listInvoicesForTenant(TENANT_A, { page: 1, limit: 100, search: "ISO-", status: "" }),
      listInvoicesForTenant(TENANT_B, { page: 1, limit: 100, search: "ISO-", status: "" }),
    ]);

    for (const row of employeesA.data as any[]) expect(row.tenant_id).toBe(TENANT_A);
    for (const row of employeesB.data as any[]) expect(row.tenant_id).toBe(TENANT_B);
    for (const row of partsA.data as any[]) expect(row.tenant_id).toBe(TENANT_A);
    for (const row of partsB.data as any[]) expect(row.tenant_id).toBe(TENANT_B);
    for (const row of invoicesA.data as any[]) expect(row.tenant_id).toBe(TENANT_A);
    for (const row of invoicesB.data as any[]) expect(row.tenant_id).toBe(TENANT_B);

    const assertDisjoint = (left: any[], right: any[]) => {
      const ids = new Set(left.map(row => row.id));
      for (const row of right) expect(ids.has(row.id)).toBe(false);
    };
    assertDisjoint(employeesA.data as any[], employeesB.data as any[]);
    assertDisjoint(partsA.data as any[], partsB.data as any[]);
    assertDisjoint(invoicesA.data as any[], invoicesB.data as any[]);

    expect(employeesA.total).toBeGreaterThan(0);
    expect(partsA.total).toBeGreaterThan(0);
    expect(invoicesA.total).toBeGreaterThan(0);

    // The admission namespace is deliberately still closed in this proof
    // commit. Reopening it is a separate security decision after this database
    // evidence passes.
    const asA = appRouter.createCaller(callerFor(TENANT_A).ctx as never);
    await expect(
      asA.employees.list({ page: 1, limit: 10, search: "", role: "" }),
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expect(
      asA.spareParts.list({ page: 1, limit: 10, search: "" }),
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expect(
      asA.invoices.list({ page: 1, limit: 10, search: "", status: "" }),
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  }, 60_000);

  it("a caller without a tenant is refused outright", async () => {
    const { customersRouter } = await import("./customers");
    const noTenant = { user: { id: 9_003, openId: "test:none", role: "admin", tenantId: "default", status: "active" } as unknown as User };
    await expect(customersRouter.createCaller(noTenant as never).list({ page: 1, limit: 10 })).rejects.toThrow();
  }, 60_000);
});
