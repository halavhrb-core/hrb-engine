import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Every column the inventory router selects, inserts, or filters on must exist.
 *
 * This guards the defect that hid behind two other defects for an entire
 * session. `scripts/provision-test-database.sh` swallowed migration errors and
 * relabelled them "already applied", so 0007_sector_operations_foundation never
 * ran. The database came up 49 tables instead of 74. `spare_parts`,
 * `grocery_items`, `spare_part_movements` and `grocery_movements` were absent,
 * `warehouses` was missing code/address/capacity/branch_id, and
 * `inventory_items` was missing barcode/reorder_point/sell_price/vat_rate.
 *
 * The router was correct. The database was short. But nothing failed until a
 * human opened a screen and got `42703 column "code" does not exist` rendered as
 * "خطأ في قاعدة البيانات" — and the first diagnosis blamed the router, which
 * would have deleted working features to match a broken schema.
 *
 * Table-count floors are not enough: a schema can have every table and still be
 * missing columns from an ALTER that failed. This asserts the actual contract the
 * running code depends on.
 */

const TABLE_COLUMNS: Record<string, string[]> = {
  branches: ["id", "tenant_id", "is_active"],
  warehouses: ["id", "tenant_id", "name", "location", "manager", "is_active", "created_at", "code", "address", "capacity", "branch_id"],
  inventory_items: [
    "id", "tenant_id", "warehouse_id", "sku", "name", "category", "unit", "quantity",
    "min_quantity", "unit_cost", "is_active", "created_at", "updated_at",
    "branch_id", "barcode", "sell_price", "vat_rate", "reorder_point",
  ],
  inventory_movements: [
    "id", "tenant_id", "item_id", "movement_type", "quantity", "reference", "notes",
    "created_by", "created_at", "quantity_before", "quantity_after", "unit_cost",
    "unit_price", "source_sector", "branch_id", "user_id",
  ],
  spare_parts: [
    "id", "tenant_id", "sku", "barcode", "name", "original_part_number", "alternate_part_number",
    "brand", "category", "compatible_make", "compatible_model", "compatible_engine",
    "cost_price", "sell_price", "vat_rate", "quantity", "min_quantity", "reorder_point", "is_active",
  ],
  spare_part_movements: [
    "id", "tenant_id", "part_id", "movement_type", "quantity", "quantity_before",
    "quantity_after", "unit_cost", "unit_price", "reference_number", "notes",
  ],
  grocery_items: [
    "id", "tenant_id", "barcode", "plu", "name", "category", "unit", "cost_price",
    "sell_price", "vat_rate", "quantity", "min_quantity", "reorder_point",
    "batch_number", "expiry_date", "expiry_alert_days", "is_active",
  ],
  grocery_movements: [
    "id", "tenant_id", "item_id", "movement_type", "quantity", "quantity_before",
    "quantity_after", "unit_cost", "unit_price", "reference_number", "notes",
  ],
};

// Isolation is not optional: a tenant-scoped table without tenant_id cannot be
// filtered, and the router would silently read across organisations.
const TENANT_SCOPED = Object.keys(TABLE_COLUMNS);

const databaseUrl = process.env.DATABASE_URL;
const describeIfDb = databaseUrl ? describe : describe.skip;

describeIfDb("inventory router schema contract", () => {
  let client: Client;
  let actual: Map<string, Set<string>>;

  beforeAll(async () => {
    client = new Client({ connectionString: databaseUrl });
    await client.connect();
    const result = await client.query(
      `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'`,
    );
    actual = new Map();
    for (const row of result.rows as Array<{ table_name: string; column_name: string }>) {
      if (!actual.has(row.table_name)) actual.set(row.table_name, new Set());
      actual.get(row.table_name)!.add(row.column_name);
    }
  });

  afterAll(async () => {
    await client?.end();
  });

  for (const [table, columns] of Object.entries(TABLE_COLUMNS)) {
    it(`${table} exists with every column the router uses`, () => {
      const present = actual.get(table);
      expect(present, `table ${table} is missing — a migration did not run`).toBeDefined();
      const missing = columns.filter(column => !present!.has(column));
      expect(missing, `${table} is missing ${missing.join(", ")}`).toEqual([]);
    });
  }

  for (const table of TENANT_SCOPED) {
    it(`${table} carries tenant_id so reads can be isolated`, () => {
      expect(actual.get(table)?.has("tenant_id")).toBe(true);
    });
  }

  it("router source references no table outside this contract", () => {
    // If a new table enters the router without entering this contract, the guard
    // silently stops covering it. Fail instead, so the contract is maintained.
    const source = readFileSync(join(process.cwd(), "server/routers/inventory.ts"), "utf8");
    const referenced = new Set<string>();
    for (const match of Array.from(source.matchAll(/\b(?:FROM|JOIN|INTO|UPDATE)\s+([a-z_][a-z0-9_]*)/gi))) {
      referenced.add(match[1].toLowerCase());
    }
    const known = new Set(Object.keys(TABLE_COLUMNS));
    const uncovered = [...referenced].filter(name => !known.has(name) && actual.has(name));
    expect(uncovered, `add these to TABLE_COLUMNS: ${uncovered.join(", ")}`).toEqual([]);
  });
});
