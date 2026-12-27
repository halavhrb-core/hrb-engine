import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { User } from "../../drizzle/schema";

const DB_URL = process.env.DATABASE_URL ?? "";
const d = DB_URL.startsWith("postgres") ? describe : describe.skip;

const suffix = Date.now().toString(36);
const TENANT_A = `madar-review-a-${suffix}`;
const TENANT_B = `madar-review-b-${suffix}`;
let db: Awaited<ReturnType<typeof import("../db").getDb>>;
let customerA = 0;
let customerB = 0;
let invoiceA = 0;
let invoiceB = 0;
const numberA = `MR-A-${suffix}`;
const numberB = `MR-B-${suffix}`;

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

d("Madar financial review — PostgreSQL tenant boundaries", () => {
  beforeAll(async () => {
    if (!/test|verify|acceptance|e2e/i.test(new URL(DB_URL).pathname))
      throw new Error("DISPOSABLE_DATABASE_REQUIRED");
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
          ${tenantId}, ${tenantId}, 'VERIFIED', NOW(), 'madar-review-test'
        )
        ON CONFLICT (tenant_id) DO UPDATE SET
          verification_status = 'VERIFIED',
          verified_at = NOW(),
          verified_by = 'madar-review-test'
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
          'madar-review-test', NOW(), '{}'::jsonb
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
          approved_by = 'madar-review-test',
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

  const day = "2026-12-18";
  const bounds = { from: day, to: day };
  const caller = async (id = TENANT_A) =>
    (await import("../routers")).appRouter.createCaller(
      context(id, 96_001) as never
    );
  beforeAll(async () => {
    const amt = Date.parse(day + "T00:00:00+03:00");
    await db!.execute(
      sql`UPDATE invoices SET createdat='2026-12-10' WHERE id IN (${invoiceA},${invoiceB})`
    );
    for (const [t, c, i] of [
      [TENANT_A, customerA, invoiceA],
      [TENANT_B, customerB, invoiceB],
    ] as const) {
      for (const [ext, num, paidAt, cur, status] of [
        ["early", 10, amt - 1, "SAR", "PAID"],
        ["inside", 20, amt, "SAR", "PAID"],
        ["last", 30, amt + 86399999, "SAR", "PAID"],
        ["late", 5, amt + 86400000, "SAR", "PAID"],
        ["foreign", 100, amt, "USD", "PAID"],
        ["edit", 100, amt, "SAR", "PENDING"],
        ["zero", 0, amt, "SAR", "PAID"],
        ["invalid", "NaN", amt, "SAR", "PAID"],
      ] as const) {
        await db!.execute(
          sql`INSERT INTO payments(tenant_id,invoice_id,customer_id,external_id,amount,currency,payment_method,payment_status,paid_at,created_at,updated_at) VALUES(${t},${i},${c},${ext},${num},${cur},'cash',${status},${paidAt},${paidAt},${paidAt})`
        );
      }
      const j = (
        await db!.execute(
          sql`INSERT INTO journal_entries(tenant_id,entry_number,date,description,status,created_at,approved_by,approved_at) VALUES(${t},'123',${day},${t},'posted',${amt},'review',NOW()) RETURNING id`
        )
      ).rows[0].id;
      for (const code of ["A", "B"]) {
        const accountId = (
          await db!.execute(
            sql`INSERT INTO accounts(tenant_id,code,name,type,created_at) VALUES(${t},${code},${code},'asset',${amt}) RETURNING id`
          )
        ).rows[0].id;
        await db!.execute(
          sql`INSERT INTO journal_lines(entry_id,account_id,account_code,account_name,debit,credit,created_at) VALUES(${j},${accountId},${code},${code},${code === "A" ? 1 : 0},${code === "A" ? 0 : 1},${amt})`
        );
      }
    }
  }, 60000);
  afterAll(async () => {
    if (!db) return;
    for (const t of [TENANT_A, TENANT_B]) {
      await db.execute(
        sql`DELETE FROM journal_lines WHERE entry_id IN (SELECT id FROM journal_entries WHERE tenant_id=${t})`
      );
      await db.execute(sql`DELETE FROM journal_entries WHERE tenant_id=${t}`);
      await db.execute(sql`DELETE FROM accounts WHERE tenant_id=${t}`);
      await db.execute(sql`DELETE FROM payments WHERE tenant_id=${t}`);
      await db.execute(sql`DELETE FROM invoices WHERE tenant_id=${t}`);
      await db.execute(sql`DELETE FROM customers WHERE tenant_id=${t}`);
      await db.execute(
        sql`DELETE FROM legal_data_admissions WHERE tenant_id=${t}`
      );
      await db.execute(
        sql`DELETE FROM tenant_subscriptions WHERE tenant_id=${t}`
      );
      await db.execute(
        sql`DELETE FROM tenant_registrations WHERE tenant_id=${t}`
      );
      await db.execute(sql`DELETE FROM tenants WHERE id=${t}`);
    }
  }, 60000);
  it("bank candidates in Riyadh business-day bounds with same references in two companies", async () => {
    const a = await caller(),
      b = await caller(TENANT_B);
    for (const [c, n] of [
      [a, numberA],
      [b, numberB],
    ] as const) {
      const r = await c.accountingBaseline.bankCandidates(bounds);
      expect(r.truncated).toBe(false);
      expect(
        r.rows.map(x => [x.date, x.reference, x.amount, x.invoiceNumber])
      ).toEqual([
        [day, "inside", "20.00", n],
        [day, "last", "30.00", n],
      ]);
    }
  }, 60000);
  it("invoice evidence filters unconfirmed, foreign and cross-tenant payments", async () => {
    const a = await caller();
    const r = await a.invoices.details({ invoiceId: invoiceA });
    expect(r.payments).toHaveLength(4);
    expect(r.items).toEqual([]);
    await expect(
      a.invoices.details({ invoiceId: invoiceB })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    const summary = await a.invoices.list({
      page: 1,
      limit: 100,
      search: "",
      status: "partial",
    });
    expect(summary.total).toEqual(1);
    expect(Number(summary.data[0].remaining)).toEqual(50);
  }, 60000);
  it("ledger forward across empty interval and no cross-tenant subledger", async () => {
    const a = await caller();
    const r = await a.accountingBaseline.customerSubledger({
      customerId: customerA,
      dateFrom: day,
      dateTo: day,
    });
    expect(r.map(x => [x.kind, Number(x.balance)])).toEqual([
      ["opening", 105],
      ["payment", 85],
      ["payment", 55],
    ]);
    const aging = await a.accountingBaseline.receivablesAging({ asOf: day });
    expect(aging.totalOutstanding).toBe(55);
    const next = await a.accountingBaseline.customerSubledger({
      customerId: customerA,
      dateFrom: "2026-12-20",
      dateTo: "2026-12-21",
    });
    expect(next.map(x => [x.kind, Number(x.balance)])).toEqual([
      ["opening", 50],
    ]);
    await expect(
      a.accountingBaseline.customerSubledger({
        customerId: customerB,
        dateFrom: day,
        dateTo: day,
      })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  }, 60000);
  it("ledger export retains two own lines only", async () => {
    const a = await caller();
    const r = await a.accounting.ledgerForExport(bounds);
    expect(r.lines.map(x => x.entry_desc)).toEqual([TENANT_A, TENANT_A]);
  }, 60000);
  it("bank candidate overflow explicit at 5001 and no truncation for other tenant", async () => {
    const a = await caller(),
      b = await caller(TENANT_B);
    const amt = Date.parse(day + "T00:00:00+03:00");
    await db!.execute(
      sql`INSERT INTO payments(tenant_id,invoice_id,customer_id,external_id,amount,currency,payment_method,payment_status,paid_at,created_at,updated_at) SELECT ${TENANT_A},${invoiceA},${customerA},'extra-' || n,1,'SAR','cash','PAID',${amt},${amt},${amt} FROM generate_series(1,4999) AS n`
    );
    const ra = await a.accountingBaseline.bankCandidates(bounds),
      rb = await b.accountingBaseline.bankCandidates(bounds);
    expect(ra.truncated).toBe(true);
    expect(ra.rows).toHaveLength(5000);
    expect(rb.truncated).toBe(false);
    expect(rb.rows).toHaveLength(2);
  }, 60000);
});
