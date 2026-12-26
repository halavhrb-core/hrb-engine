import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import pg from "pg";
import { expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";
import { sourceAgentRouter } from "./routers/sourceAgent";

const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("./db", () => ({ getDb }));

// Opt in with a dedicated PostgreSQL test connection. Only transaction-local
// fixture tables are visible and no production DATABASE_URL is consulted.
it.skipIf(!process.env.HRB_TEST_DATABASE_URL)("compares only the active tenant's matched purchase lines", async () => {
  const client = new pg.Client({ connectionString: process.env.HRB_TEST_DATABASE_URL });
  const dialect = new PgDialect();
  const dir = mkdtempSync(join(realpathSync(process.cwd()), ".price-audit-pg-"));
  const file = join(dir, "quotes.json");
  const caller = (tenantId: string) => sourceAgentRouter.createCaller({
    user: { id: 100, openId: "owner-a", role: "admin", status: "active", tenantId },
    req: { headers: { "x-tenant-id": "tenant-b" } }, res: {},
  } as unknown as TrpcContext);

  try {
    await client.connect();
    await client.query("BEGIN");
    await client.query("SET LOCAL search_path TO pg_temp");
    getDb.mockResolvedValue({ execute: (query: SQL) => {
      const statement = dialect.sqlToQuery(query);
      return client.query(statement.sql, statement.params);
    } });
    for (const table of [
      "tenant_memberships (tenant_id text, user_open_id text, status text)",
      "tenants (id text, is_active boolean)",
      "invoices (tenant_id text, status text, amount numeric(12,2))",
      "inventory_items (tenant_id text, id integer, barcode text, unit text, is_active boolean)",
      "retail_purchase_requests (tenant_id text, request_id uuid, currency char(3), status text)",
      "retail_purchase_request_lines (tenant_id text, request_id uuid, line_id bigint, item_id integer)",
      "retail_goods_receipts (tenant_id text, receipt_id uuid, request_id uuid, status text, received_at timestamptz)",
      "retail_goods_receipt_lines (tenant_id text, receipt_id uuid, line_id bigint, request_line_id bigint, actual_unit_cost numeric(14,2), received_quantity numeric(12,3))",
    ]) await client.query("CREATE TEMP TABLE " + table);

    const key = generateKeyPairSync("ed25519");
    const data = Buffer.from(JSON.stringify({
      schema: "HRB_WHOLESALE_V1", producer: "market-research",
      quotes: [{
        gtin: "4006381333931", currency: "SAR", unit: "piece", unitPrice: "10.20",
        observedAt: new Date(Date.now() - 60_000).toISOString(), sourceSha256: "a".repeat(64),
      }],
    }));
    writeFileSync(file, data);
    writeFileSync(file + ".sig", sign(null, data, key.privateKey).toString("base64"));
    vi.stubEnv("PLATFORM_OWNER_USER_IDS", "100");
    vi.stubEnv("HRB_RUNTIME_ZONE", "sovereign");
    vi.stubEnv("GOOGLE_CLOUD_REGION", "me-central2");
    vi.stubEnv("HRB_VERIFIED_QUOTES_FILE", file);
    vi.stubEnv("HRB_QUOTES_PUBLIC_KEY_PEM", key.publicKey.export({ format: "pem", type: "spki" }).toString());

    // Deliberately collide local identifiers to exercise every tenant_id join.
    const request = randomUUID(), receipt = randomUUID();
    for (const tenant of ["tenant-a", "tenant-b"]) {
      const own = tenant === "tenant-a";
      await client.query("INSERT INTO tenants VALUES ($1, true)", [tenant]);
      await client.query("INSERT INTO tenant_memberships VALUES ($1, $2, 'active')", [tenant, own ? "owner-a" : "owner-b"]);
      await client.query("INSERT INTO invoices VALUES ($1, 'paid', 10.30)", [tenant]);
      await client.query("INSERT INTO inventory_items VALUES ($1, 1, '4006381333931', 'piece', true)", [tenant]);
      await client.query("INSERT INTO retail_purchase_requests VALUES ($1, $2, 'SAR', 'RECEIVED')", [tenant, request]);
      await client.query("INSERT INTO retail_purchase_request_lines VALUES ($1, $2, 1, 1)", [tenant, request]);
      await client.query("INSERT INTO retail_goods_receipts VALUES ($1, $2, $3, 'MATCHED', now())", [tenant, receipt, request]);
      await client.query("INSERT INTO retail_goods_receipt_lines VALUES ($1, $2, 1, 1, $3, 1)", [tenant, receipt, own ? "10.30" : "999.99"]);
    }
    const report = await caller("tenant-a").tenantPriceAudit();
    expect(report).toMatchObject({
      snapshot: "VERIFIED", customer_invoices: { count: 1, status: "MISSING_PRODUCT_LINES" },
      supplier_invoice_lines: { reviewed: 1, comparisons: [{ unit_delta: "0.10", direction: "ABOVE" }] },
    });
    expect(JSON.stringify(report)).not.toContain("999.99");
    await expect(caller("tenant-b").tenantPriceAudit()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await client.query("UPDATE retail_goods_receipts SET status='PENDING_MATCH' WHERE tenant_id='tenant-a'");
    expect((await caller("tenant-a").tenantPriceAudit()).supplier_invoice_lines).toMatchObject({ reviewed: 0, comparisons: [] });
    await client.query("UPDATE tenant_memberships SET status='revoked' WHERE user_open_id='owner-a'");
    await expect(caller("tenant-a").tenantPriceAudit()).rejects.toMatchObject({ code: "FORBIDDEN" });
  } finally {
    vi.unstubAllEnvs();
    rmSync(dir, { force: true, recursive: true });
    await client.query("ROLLBACK").catch(() => {});
    await client.end();
  }
}, 20_000);
