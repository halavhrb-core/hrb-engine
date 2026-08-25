import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findDestructiveStatements, findSeedDataStatements } from "../testing/destructiveSql";

const routerSource = readFileSync(new URL("./inventory.ts", import.meta.url), "utf8");
const migrationSource = readFileSync(new URL("../../drizzle/0007_sector_operations_foundation.sql", import.meta.url), "utf8");

describe("tenant-safe sector operations", () => {
  it("does not restore the legacy fixed tenant id", () => {
    expect(routerSource).not.toMatch(/tenant_id\s*=\s*1/i);
    expect(routerSource).not.toMatch(/VALUES\s*\(\s*1\s*,/i);
  });

  it("requires admitted tenant procedures for every exposed operation", () => {
    expect(routerSource).not.toContain("protectedProcedure");
    expect(routerSource).not.toContain("publicProcedure");
    expect(routerSource).toContain("admittedEnterpriseProcedure");
    expect(routerSource).toContain("ctx.tenantId");
  });

  it("updates stock atomically and rejects negative inventory", () => {
    expect(routerSource).toContain("quantity+${movementDelta}>=0");
    expect(routerSource).toContain("RETURNING (quantity-${movementDelta})");
    expect(routerSource).toContain("INSUFFICIENT_STOCK");
    expect(routerSource).toContain("db.transaction");
  });

  it("materializes all three inventory sectors in PostgreSQL", () => {
    for (const table of ["inventory_items", "spare_parts", "spare_part_movements", "grocery_items", "grocery_movements"]) {
      expect(migrationSource).toContain(table);
    }
    // `ON DELETE RESTRICT` is a protective foreign-key action, not a destructive
    // statement, so the old bare-keyword assertions could never pass on this
    // migration. See server/testing/destructiveSql.ts.
    expect(findDestructiveStatements(migrationSource)).toEqual([]);
    expect(findSeedDataStatements(migrationSource)).toEqual([]);
  });

  it("adds tenant keys to logistics and accounting legacy tables", () => {
    for (const table of ["vehicles", "employees", "customers", "shipments", "trips", "invoices", "drivers", "journal_lines"]) {
      expect(migrationSource).toContain(`ALTER TABLE IF EXISTS ${table} ADD COLUMN IF NOT EXISTS tenant_id`);
    }
  });
});
