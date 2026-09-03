import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "pg";

const databaseUrl = process.env.DATABASE_URL;
const describeIfDb = databaseUrl ? describe : describe.skip;

async function expectViolation(operation: Promise<unknown>) {
  try {
    await operation;
    throw new Error("EXPECTED_CONSTRAINT_VIOLATION");
  } catch (error) {
    expect(String((error as { message?: unknown }).message ?? error)).toMatch(/check constraint|violates/i);
  }
}

describeIfDb("retail emergency sale source-kind native PostgreSQL contract", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const tenantId = `retail-source-${suffix}`.slice(0, 63);
  let client: Client;

  const insert = (sourceKind: string, saleRef = `sale-${randomUUID()}`) => client.query(
    `INSERT INTO retail_emergency_sales
      (sale_id, tenant_id, sale_ref, receipt_number, branch_id, cash_drawer_ref, source_kind, payment_method, subtotal, vat_total, total, cashier_user_id)
     VALUES ($1,$2,$3,$4,1,'DRAWER-TEST',$5,'CASH',10,0,10,1)`,
    [randomUUID(), tenantId, saleRef, `TEST-${randomUUID().slice(0, 12)}`, sourceKind],
  );

  beforeAll(async () => {
    client = new Client({ connectionString: databaseUrl });
    await client.connect();
  });

  afterAll(async () => {
    if (!client) return;
    await client.query("DELETE FROM retail_emergency_sales WHERE tenant_id=$1", [tenantId]);
    await client.end();
  });

  it("accepts the canonical keyboard-wedge reader and legacy Bluetooth provenance", async () => {
    await insert("KEYBOARD_WEDGE_SCANNER");
    await insert("BLUETOOTH_SCANNER");
    const result = await client.query(
      "SELECT source_kind FROM retail_emergency_sales WHERE tenant_id=$1 ORDER BY source_kind",
      [tenantId],
    );
    expect(result.rows.map(row => row.source_kind)).toEqual(["BLUETOOTH_SCANNER", "KEYBOARD_WEDGE_SCANNER"]);
  });

  it("rejects an arbitrary device-source string", async () => {
    await expectViolation(insert("UNKNOWN_SCANNER"));
  });
});
