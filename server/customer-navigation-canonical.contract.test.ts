import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ENTERPRISE_NAVIGATION } from "../client/src/navigation/enterpriseNavigation";
import { INTEGRATION_CATALOG } from "../shared/integration-catalog";
import { integrationShortcuts } from "../shared/integration-shortcuts";

const read = (name: string) => readFileSync(resolve(process.cwd(), name), "utf8");

describe("HRB customer entry-point consolidation", () => {
  it("never advertises route-only placeholders as working customer services", () => {
    const advertised = new Set([
      ...ENTERPRISE_NAVIGATION.flatMap(group => group.items.map(item => item.path)),
      ...integrationShortcuts(false).map(item => item.path),
      ...INTEGRATION_CATALOG.flatMap(item => item.workspacePath ? [item.workspacePath] : []),
    ]);
    const placeholders = [
      "/accounting/banks", "/accounting/fixed-assets", "/accounting/tax-zakat",
      "/projects/contracts", "/projects/boq", "/projects/progress-claims",
      "/projects/quality-safety", "/hr/recruitment", "/hr/performance",
      "/hr/training", "/documents/archive", "/crm/contracts",
      "/crm/quotations", "/crm/complaints",
    ];
    for (const path of placeholders) {
      expect(advertised.has(path), `placeholder advertised: ${path}`).toBe(false);
    }
  });

  it("rejects duplicated accounting and inventory navigation destinations", () => {
    const visiblePaths = ENTERPRISE_NAVIGATION.flatMap(group => group.items.map(item => item.path));
    expect(visiblePaths.filter(path => path === "/accounting")).toHaveLength(1);
    expect(visiblePaths.filter(path => path === "/inventory")).toHaveLength(1);
    for (const alias of ["/sectors/accounting", "/sectors/inventory", "/sectors/warehouse"]) {
      expect(visiblePaths).not.toContain(alias);
    }
  });

  it("requires an actual verified provider result before showing follow-up workspaces", () => {
    const setup = read("client/src/components/CustomerConnectionSetup.tsx");
    expect(setup).toContain("followup && verify.data?.verified === true");
    expect(integrationShortcuts(false)).toEqual([]);
  });

  it("never invents a verified zero when accounting or inventory APIs are unavailable", () => {
    const finance = read("client/src/pages/sectors/AccountingSector.tsx");
    const inventory = read("client/src/pages/sectors/InventorySector.tsx");
    expect(finance).toContain("verifiedAmount(s?.totalRevenue)");
    expect(finance).toContain("verifiedCount(s?.pendingEntries)");
    expect(finance).not.toContain("fmt(s?.totalRevenue ?? 0)");
    expect(inventory).toContain("stats.isError");
    expect(inventory).not.toContain("value={s?.total_items??0}");
    expect(inventory).not.toContain("Number(s?.total_value??0)");
  });

  it("sends public marketing visitors through real signup and usable fleet routes", () => {
    const landing = read("client/src/pages/LandingPage.tsx");
    const app = read("client/src/App.tsx");
    expect(landing).toContain('navigate("/login?mode=signup")');
    expect(landing).toContain('workspacePath: "/logistics/fleet"');
    expect(landing).not.toContain('workspacePath: "/logistics/tracking"');
    expect(app).toContain('<Route path="logistics/fleet" element={<Fleet />} />');
  });

  it("recognizes the platform owner by the server scope, not admin role text", () => {
    const owner = read("client/src/components/OwnerQuickAccess.tsx");
    expect(owner).toContain('access.shell !== "PLATFORM_OWNER"');
    expect(owner).toContain("access.isPlatformOwner !== true");
    expect(owner).not.toContain('from "wouter"');
  });
});
