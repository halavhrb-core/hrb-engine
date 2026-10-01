import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const read = (file: string) => readFileSync(resolve(root, file), "utf8");

describe("canonical route reuse closure", () => {
  it("reuses the live accounting surface for the three previously placeholder routes", () => {
    const sector = read("client/src/pages/sectors/AccountingSector.tsx");
    expect(sector).toContain("initialView?: AccountingView");
    expect(read("client/src/pages/accounting/ChartOfAccounts.tsx")).toContain('initialView="accounts"');
    expect(read("client/src/pages/accounting/JournalEntries.tsx")).toContain('initialView="journal"');
    expect(read("client/src/pages/accounting/GeneralLedger.tsx")).toContain('initialView="ledger"');
    expect(sector).toContain("trpc.accounting.getAccounts.useQuery");
    expect(sector).toContain("trpc.accounting.getJournalEntries.useQuery");
    expect(sector).toContain("trpc.accounting.getLedger.useQuery");
  });

  it("reuses the live inventory surface for inventory and warehouse aliases", () => {
    const sector = read("client/src/pages/sectors/InventorySector.tsx");
    expect(sector).toContain("initialTab?: InventoryTab");
    const expected: Record<string, string> = {
      "client/src/pages/inventory/InventoryDashboard.tsx": 'initialTab="items"',
      "client/src/pages/inventory/InventoryItems.tsx": 'initialTab="items"',
      "client/src/pages/inventory/InventoryMovements.tsx": 'initialTab="movements"',
      "client/src/pages/warehouse/WarehouseDashboard.tsx": 'initialTab="warehouses"',
      "client/src/pages/warehouse/Items.tsx": 'initialTab="items"',
      "client/src/pages/warehouse/StockMovements.tsx": 'initialTab="movements"',
    };
    for (const [file, marker] of Object.entries(expected)) {
      expect(read(file)).toContain(marker);
    }
    expect(sector).toContain("trpc.inventory.listItems.useQuery");
    expect(sector).toContain("trpc.inventory.listMovements.useQuery");
    expect(sector).toContain("trpc.inventory.listWarehouses.useQuery");
  });

  it("reuses the canonical inventory and accounting report surfaces for remaining exact aliases", () => {
    expect(read("client/src/pages/warehouse/Inventory.tsx")).toContain('initialTab="items"');
    expect(read("client/src/pages/accounting/FinancialReports.tsx")).toContain('initialView="charts"');
    expect(read("client/src/pages/sectors/InventorySector.tsx")).toContain("trpc.inventory.listItems.useQuery");
    expect(read("client/src/pages/sectors/AccountingSector.tsx")).toContain("trpc.accounting.getMonthlySummary.useQuery");
  });

  it("binds both project entry routes to the existing tenant-scoped projects router", () => {
    const workspace = read("client/src/pages/projects/ProjectsWorkspace.tsx");
    expect(read("client/src/pages/projects/ProjectsDashboard.tsx")).toContain('mode="dashboard"');
    expect(read("client/src/pages/projects/ProjectsList.tsx")).toContain('mode="list"');
    expect(workspace).toContain("trpc.projects.getStats.useQuery");
    expect(workspace).toContain("trpc.projects.list.useQuery");
    expect(workspace).toContain("trpc.projects.create.useMutation");
    expect(workspace).toContain("statsQuery.isLoading && !stats");
    expect(workspace).toContain("statsQuery.isError || !stats");
    expect(workspace).toContain("لم تُستبدل بقيم صفرية");
    expect(workspace).not.toContain("stats?.total ?? 0");
    expect(workspace).not.toContain("stats?.active ?? 0");
    expect(workspace).not.toContain("In Development");
  });

  it("normalizes relative React Router paths before navigation discovery", () => {
    const audit = read("scripts/audit-routes-depth.mjs");
    expect(audit).toContain("function normalizeRoutePath(route)");
    expect(audit).toContain("const normalized = normalizeRoutePath(route)");
    expect(audit).toContain("const q1 = JSON.stringify(normalized)");
    expect(audit).not.toContain('const q1 = `"${route}"`');
  });
});
