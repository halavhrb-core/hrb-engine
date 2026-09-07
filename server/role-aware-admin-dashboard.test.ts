import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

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

  it("gives a supermarket owner bounded access to the existing operating paths", () => {
    for (const path of [
      "/retail/pos",
      "/retail/operations",
      "/inventory/items",
      "/inventory/count",
      "/warehouse/purchase-orders",
      "/accounting",
      "/admin/users",
      "/admin/roles",
      "/setup/template",
      "/integrations",
    ]) {
      expect(dashboard).toContain('path: "' + path + '"');
    }
    expect(dashboard).toContain("!choice.requiredModule || enabled.has(choice.requiredModule)");
    expect(dashboard).toContain(".slice(0, 5)");
  });

  it("fails closed when the server cannot prove the account scope", () => {
    expect(dashboard).toContain("تعذر تجهيز الواجهة بأمان");
    expect(dashboard).toContain("لم تُعرض أي بيانات أو صلاحيات بديلة");
  });
});
