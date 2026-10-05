import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { businessActivityDashboardActionPaths } from "../shared/business-activities";

const dashboard = readFileSync(
  new URL("../client/src/pages/admin/AdminDashboard.tsx", import.meta.url),
  "utf8",
);

describe("role-aware administration shell", () => {
  it("derives the shell from the server instead of an email or browser role", () => {
    expect(dashboard).toContain("trpc.modules.current.useQuery");
    expect(dashboard).toContain('access.data?.access.shell === "PLATFORM_OWNER"');
    expect(dashboard).toContain("access.data?.access.isPlatformOwner === true");
    expect(dashboard).not.toMatch(/ferad@|hrb935190@|localStorage|sessionStorage/i);
  });

  it("keeps platform controls out of the tenant action registry", () => {
    const tenantStart = dashboard.indexOf("const TENANT_ACTIONS");
    const platformStart = dashboard.indexOf("const PLATFORM_ACTIONS");
    const loadingStart = dashboard.indexOf("function Loading");
    const tenantActions = dashboard.slice(tenantStart, platformStart);
    const platformActions = dashboard.slice(platformStart, loadingStart);

    expect(platformActions).toContain('"/admin/tenants"');
    expect(platformActions).toContain('"/admin/platform-monitor"');
    expect(tenantActions).not.toContain('"/admin/tenants"');
    expect(tenantActions).not.toContain('"/admin/platform"');
    expect(tenantActions).not.toContain('"/command"');
  });

  it("gives a supermarket owner bounded access to the canonical activity actions", () => {
    const paths = businessActivityDashboardActionPaths("SUPERMARKET_GROCERY");
    for (const path of [
      "/advisor",
      "/retail/pos",
      "/inventory/items",
      "/inventory/count",
      "/warehouse/purchase-orders",
      "/accounting/invoices",
      "/reports",
      "/integrations",
      "/admin/users",
      "/setup/template",
    ]) {
      expect(paths).toContain(path);
      expect(dashboard).toContain('path: "' + path + '"');
    }
    for (const unrelated of ["/sectors/manufacturing", "/sectors/agriculture", "/logistics/shipments"]) {
      expect(paths).not.toContain(unrelated);
    }
    expect(dashboard).toContain("businessActivityDashboardActionPaths");
    expect(dashboard).toContain("enabled.has(choice.requiredModule)");
    expect(dashboard).toContain(".slice(0, 5)");
  });

  it("fails closed when the server cannot prove the account scope", () => {
    expect(dashboard).toContain("تعذر تجهيز الواجهة بأمان");
    expect(dashboard).toContain("لم تُعرض أي خدمة بديلة أو افتراضية");
  });
});
