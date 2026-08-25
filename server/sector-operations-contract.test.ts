import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { findDestructiveStatements, findSeedDataStatements } from "./testing/destructiveSql";

const root = resolve(process.cwd());
const inventory = readFileSync(resolve(root, "server/routers/inventory.ts"), "utf8");
const foundation = readFileSync(resolve(root, "drizzle/0007_sector_operations_foundation.sql"), "utf8");
const orchestration = readFileSync(resolve(root, "drizzle/0008_service_orchestration_postgresql.sql"), "utf8");
const workflows = readFileSync(resolve(root, "drizzle/0009_sector_workflows.sql"), "utf8");

describe("sector operational contracts", () => {
  it("keeps sector routes behind tenant admission", () => {
    expect(inventory).toContain("admittedEnterpriseProcedure");
    expect(inventory).toContain("ctx.tenantId");
    expect(inventory).not.toMatch(/tenant_id\s*=\s*1/);
    expect(inventory).not.toContain("'default'");
  });

  it("serializes stock mutation and refuses negative stock", () => {
    expect(inventory).toContain("db.transaction");
    expect(inventory).toContain("quantity+${movementDelta}>=0");
    expect(inventory).toContain("RETURNING (quantity-${movementDelta})");
    expect(inventory).toContain("INSUFFICIENT_STOCK");
  });

  it("materializes all three operational sectors without destructive migration", () => {
    for (const table of ["inventory_items", "spare_parts", "spare_part_movements", "grocery_items", "grocery_movements"]) {
      expect(foundation).toContain(table);
    }
    // Was `not.toMatch(/\bDELETE\b/i)`, which this migration can never satisfy: it
    // declares `REFERENCES spare_parts(id) ON DELETE RESTRICT` — a *protective*
    // foreign-key action — and its own header comment contains the word. A test
    // that cannot pass carries no signal: a genuinely destructive migration would
    // have produced the same red that everyone had learned to ignore.
    expect(findDestructiveStatements(foundation)).toEqual([]);
    expect(findSeedDataStatements(foundation)).toEqual([]);
  });

  it("provides durable idempotent service orchestration on PostgreSQL", () => {
    for (const table of ["service_catalog", "tenant_services", "provider_registry", "service_jobs", "service_usage_ledger", "service_audit_events"]) {
      expect(orchestration).toContain(table);
    }
    expect(orchestration).toContain("UNIQUE (tenant_id, service_key, idempotency_key)");
    expect(orchestration).toContain("max_attempts BETWEEN 1 AND 3");
    expect(orchestration).not.toContain("AUTO_INCREMENT");
    expect(findDestructiveStatements(orchestration)).toEqual([]);
    expect(findSeedDataStatements(orchestration)).toEqual([]);
  });

  it("materializes purchase, sale, transfer, count, workshop and POS workflows", () => {
    for (const table of ["purchase_orders", "purchase_order_lines", "sales_orders", "sales_order_lines", "stock_transfers", "stock_transfer_lines", "stock_counts", "stock_count_lines", "spare_part_reservations", "workshop_orders", "workshop_order_parts", "pos_receipts"]) {
      expect(workflows).toContain(table);
    }
    expect(workflows).toContain("journal_entry_id");
    expect(findDestructiveStatements(workflows)).toEqual([]);
    expect(findSeedDataStatements(workflows)).toEqual([]);
  });

  it("does not introduce MySQL syntax into the new operational migrations", () => {
    for (const source of [foundation, orchestration, workflows]) {
      expect(source).not.toContain("AUTO_INCREMENT");
      expect(source).not.toContain("ON UPDATE CURRENT_TIMESTAMP");
      expect(source).not.toContain("`service_");
    }
  });
});
