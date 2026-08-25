import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  new URL("../../drizzle/0037_inventory_tenant_foreign_keys.sql", import.meta.url),
  "utf8",
);
const router = readFileSync(new URL("./inventory.ts", import.meta.url), "utf8");

describe("inventory tenant foreign-key contract", () => {
  it("makes inventory and shipment relationships tenant-aware", () => {
    expect(migration).toContain("inventory_items_tenant_warehouse_fk");
    expect(migration).toContain("FOREIGN KEY (tenant_id, warehouse_id)");
    expect(migration).toContain("inventory_movements_tenant_item_fk");
    expect(migration).toContain("FOREIGN KEY (tenant_id, item_id)");
    expect(migration).toContain("shipments_tenant_customer_fk");
    expect(migration).toContain("FOREIGN KEY (tenant_id, customerid)");
  });

  it("rejects cross-tenant warehouse assignment and avoids dynamic raw SQL", () => {
    expect(router).toContain("WAREHOUSE_NOT_FOUND_IN_TENANT");
    expect(router).not.toContain("sql.raw(");
  });
});
