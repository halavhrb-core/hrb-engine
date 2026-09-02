import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const dashboard = readFileSync(
  new URL("../client/src/pages/admin/AdminDashboard.tsx", import.meta.url),
  "utf8",
);

describe("role-aware administration shell", () => {
  it("derives the shell from the server instead of an email or browser role", () => {
    expect(dashboard).toContain("trpc.modules.current.useQuery");
    expect(dashboard).toContain('access.data.access.shell === "PLATFORM_OWNER"');
    expect(dashboard).toContain("access.data.access.isPlatformOwner === true");
    expect(dashboard).not.toMatch(/ferad@|hrb935190@|localStorage|sessionStorage/i);
  });

  it("keeps platform controls out of the tenant area registry", () => {
    const platformStart = dashboard.indexOf("const PLATFORM_AREAS");
    const tenantStart = dashboard.indexOf("const TENANT_AREAS");
    const loadingStart = dashboard.indexOf("function Loading");
    const platformAreas = dashboard.slice(platformStart, tenantStart);
    const tenantAreas = dashboard.slice(tenantStart, loadingStart);

    expect(platformAreas).toContain('"/admin/tenants"');
    expect(platformAreas).toContain('"/admin/platform-monitor"');
    expect(tenantAreas).not.toContain('"/admin/tenants"');
    expect(tenantAreas).not.toContain('"/admin/platform"');
    expect(tenantAreas).not.toContain('"/command"');
  });

  it("gives a supermarket tenant a complete tenant-scoped operating path", () => {
    for (const path of [
      "/dashboard",
      "/retail",
      "/retail/operations",
      "/inventory",
      "/warehouse/purchase-orders",
      "/accounting",
      "/admin/users",
      "/admin/roles",
      "/admin/audit-log",
      "/setup/template",
      "/onboarding/data",
    ]) {
      expect(dashboard).toContain(`path: "${path}"`);
    }
    expect(dashboard).toContain('enabled.has(area.requiredModule)');
    expect(dashboard).toContain('!enabled.has("retail")');
  });

  it("fails closed when the server cannot prove the account scope", () => {
    expect(dashboard).toContain("تعذر التحقق من نطاق الحساب");
    expect(dashboard).toContain("لم تُفتح لوحة الإدارة احترازيًا");
  });
});
