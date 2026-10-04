import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findDestructiveStatements, findSeedDataStatements } from "./testing/destructiveSql";

const migration = readFileSync(new URL("../drizzle/0066_factory_maintenance_engine.sql", import.meta.url), "utf8");
const routerSource = readFileSync(new URL("./routers/maintenance.ts", import.meta.url), "utf8");
const ui = readFileSync(new URL("../client/src/pages/sectors/MaintenanceSector.tsx", import.meta.url), "utf8");
const root = readFileSync(new URL("./routers.ts", import.meta.url), "utf8");

describe("factory maintenance engine", () => {
  it("uses additive tenant-bound tables with no seed data", () => {
    expect(migration).toContain("factory_maintenance_assets");
    expect(migration).toContain("factory_maintenance_plans");
    expect(migration).toContain("factory_maintenance_work_orders");
    expect(findDestructiveStatements(migration)).toEqual([]);
    expect(findSeedDataStatements(migration)).toEqual([]);
  });

  it("keeps every maintenance query and mutation tenant-scoped", () => {
    expect(routerSource).toContain('admittedEnterpriseProcedure("maintenance", "maintenance")');
    expect(routerSource).toContain("tenant_id=" + "$" + "{ctx.tenantId}");
    expect(routerSource).toContain("generateDue");
    expect(routerSource).toContain("completeWorkOrder");
    expect(root).toContain("maintenance: maintenanceRouter");
  });

  it("routes missing factory setup instead of rendering an empty maintenance page", () => {
    expect(ui).toContain('navigate("/locations/branches")');
    expect(ui).toContain("محرك الصيانة الوقائية");
    expect(ui).toContain("توليد المستحق");
    expect(ui).toContain("خطة صيانة وقائية");
  });
});
