import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { User } from "../../drizzle/schema";

const DB_URL = process.env.DATABASE_URL ?? "";
const d = DB_URL.startsWith("postgres") ? describe : describe.skip;

const suffix = Date.now().toString(36);
const TENANT_A = `invoice-isolation-a-${suffix}`;
const TENANT_B = `invoice-isolation-b-${suffix}`;
let db: Awaited<ReturnType<typeof import("../db").getDb>>;
let customerA = 0;
let customerB = 0;
let invoiceA = 0;
let invoiceB = 0;
const numberA = `INV-A-${suffix}`;
const numberB = `INV-B-${suffix}`;

function context(tenantId: string, id: number) {
  return {
    user: {
      id,
      openId: `invoice-test:${tenantId}`,
      role: "admin",
      tenantId,
      status: "active",
    } as unknown as User,
  };
}

d("invoice list — PostgreSQL tenant isolation and legal admission", () => {
  beforeAll(async () => {
    const { getDb } = await import("../db");
    db = await getDb();
    if (!db) throw new Error("database unavailable");

    for (const tenantId of [TENANT_A, TENANT_B]) {
      await db.execute(sql`
        INSERT INTO tenants (id, name, plan, is_active)
        VALUES (${tenantId}, ${tenantId}, 'full_platform', true)
        ON CONFLICT (id) DO UPDATE SET is_active = true
      `);
      await db.execute(sql`
        INSERT INTO tenant_registrations (
          tenant_id, legal_name, verification_status, verified_at, verified_by
        )
        VALUES (
          ${tenantId}, ${tenantId}, 'VERIFIED', NOW(), 'invoice-isolation-test'
        )
        ON CONFLICT (tenant_id) DO UPDATE SET
          verification_status = 'VERIFIED',
          verified_at = NOW(),
          verified_by = 'invoice-isolation-test'
      `);
      await db.execute(sql`
        INSERT INTO tenant_subscriptions (
          tenant_id, plan_code, status, activated_at
        )
        VALUES (${tenantId}, 'FULL_PLATFORM', 'ACTIVE', NOW())
        ON CONFLICT (tenant_id) DO UPDATE SET
          status = 'ACTIVE',
          activated_at = NOW()
      `);
      await db.execute(sql`
        INSERT INTO legal_data_admissions (
          tenant_id, status, isolation_revision, privacy_notice_version,
          dpa_version, retention_policy_version, incident_response_version,
          data_residency_reviewed, cross_border_processing,
          approved_by, approved_at, evidence
        )
        VALUES (
          ${tenantId}, 'APPROVED', 'ISO-INVOICE-TEST', 'PN-TEST',
          'DPA-TEST', 'RET-TEST', 'IR-TEST', true, false,
          'invoice-isolation-test', NOW(), '{}'::jsonb
        )
        ON CONFLICT (tenant_id) DO UPDATE SET
          status = 'APPROVED',
          isolation_revision = 'ISO-INVOICE-TEST',
          privacy_notice_version = 'PN-TEST',
          dpa_version = 'DPA-TEST',
          retention_policy_version = 'RET-TEST',
          incident_response_version = 'IR-TEST',
          data_residency_reviewed = true,
          cross_border_processing = false,
          approved_by = 'invoice-isolation-test',
          approved_at = NOW()
      `);
    }

    const ca = await db.execute(sql`
      INSERT INTO customers (tenant_id, name, status)
      VALUES (${TENANT_A}, 'عميل فاتورة مشترك', 'active')
      RETURNING id
    `);
    customerA = Number(ca.rows[0]?.id);

    const cb = await db.execute(sql`
      INSERT INTO customers (tenant_id, name, status)
      VALUES (${TENANT_B}, 'عميل فاتورة مشترك', 'active')
      RETURNING id
    `);
    customerB = Number(cb.rows[0]?.id);

    const ia = await db.execute(sql`
      INSERT INTO invoices (
        invoicenumber, customerid, amount, tax, status, tenant_id
      )
      VALUES (${numberA}, ${customerA}, 100, 15, 'sent', ${TENANT_A})
      RETURNING id
    `);
    invoiceA = Number(ia.rows[0]?.id);

    const ib = await db.execute(sql`
      INSERT INTO invoices (
        invoicenumber, customerid, amount, tax, status, tenant_id
      )
      VALUES (${numberB}, ${customerB}, 900, 135, 'sent', ${TENANT_B})
      RETURNING id
    `);
    invoiceB = Number(ib.rows[0]?.id);
  }, 60_000);

  afterAll(async () => {
    if (!db) return;
    if (invoiceA) await db.execute(sql`DELETE FROM invoices WHERE id = ${invoiceA}`);
    if (invoiceB) await db.execute(sql`DELETE FROM invoices WHERE id = ${invoiceB}`);
    if (customerA) await db.execute(sql`DELETE FROM customers WHERE id = ${customerA}`);
    if (customerB) await db.execute(sql`DELETE FROM customers WHERE id = ${customerB}`);
    for (const tenantId of [TENANT_A, TENANT_B]) {
      await db.execute(sql`DELETE FROM legal_data_admissions WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM tenant_subscriptions WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM tenant_registrations WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM tenants WHERE id = ${tenantId}`);
    }
  }, 60_000);

  it("each tenant sees only its own invoice and matching customer", async () => {
    const { appRouter } = await import("../routers");
    const a = appRouter.createCaller(context(TENANT_A, 96_001) as never);
    const b = appRouter.createCaller(context(TENANT_B, 96_002) as never);

    const listA = await a.invoices.list({ page: 1, limit: 100, search: "", status: "" });
    const listB = await b.invoices.list({ page: 1, limit: 100, search: "", status: "" });

    const idsA = new Set(listA.data.map((row: any) => Number(row.id)));
    const idsB = new Set(listB.data.map((row: any) => Number(row.id)));

    expect(idsA.has(invoiceA)).toBe(true);
    expect(idsA.has(invoiceB)).toBe(false);
    expect(idsB.has(invoiceB)).toBe(true);
    expect(idsB.has(invoiceA)).toBe(false);

    const ownA = listA.data.find((row: any) => Number(row.id) === invoiceA) as any;
    expect(ownA.customerName).toBe("عميل فاتورة مشترك");
  }, 60_000);

  it("searching for another tenant invoice number never crosses the boundary", async () => {
    const { appRouter } = await import("../routers");
    const a = appRouter.createCaller(context(TENANT_A, 96_001) as never);

    const result = await a.invoices.list({
      page: 1,
      limit: 100,
      search: numberB,
      status: "",
    });

    expect(result.data.some((row: any) => Number(row.id) === invoiceB)).toBe(false);
    expect(result.total).toBe(0);
  }, 60_000);

  it("status filtering remains tenant-scoped", async () => {
    const { appRouter } = await import("../routers");
    const a = appRouter.createCaller(context(TENANT_A, 96_001) as never);

    const sent = await a.invoices.list({
      page: 1,
      limit: 100,
      search: "",
      status: "sent",
    });
    const paid = await a.invoices.list({
      page: 1,
      limit: 100,
      search: "",
      status: "paid",
    });

    expect(sent.data.some((row: any) => Number(row.id) === invoiceA)).toBe(true);
    expect(paid.data.some((row: any) => Number(row.id) === invoiceA)).toBe(false);
  }, 60_000);
});
