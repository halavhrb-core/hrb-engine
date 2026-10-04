import { describe, expect, it } from "vitest";
import { CORE_MODULES, MODULE_CODES, type ModuleCode } from "@shared/enterprise-modules";
import { buildEnterpriseNavigation } from "./enterpriseNavigation";

function pathsFor(
  enabledModules: readonly ModuleCode[],
  permissions: readonly string[],
  role = "user",
  isPlatformOwner = false,
) {
  return buildEnterpriseNavigation({ enabledModules, permissions, role, isPlatformOwner })
    .flatMap(group => group.items)
    .map(item => item.path);
}

describe("enterprise navigation", () => {
  it("keeps factories, farms and stores out of locations", () => {
    const groups = buildEnterpriseNavigation({
      enabledModules: [...CORE_MODULES, "manufacturing", "agriculture", "retail"],
      permissions: ["*"],
      role: "admin",
    });
    const locations = groups.find(group => group.id === "locations-assets");
    const paths = locations?.items.map(item => item.path) ?? [];

    expect(paths).toContain("/locations/branches");
    expect(paths).toContain("/locations/warehouses");
    expect(paths).not.toContain("/locations/factories");
    expect(paths).not.toContain("/locations/farms");
    expect(paths).not.toContain("/locations/stores");
  });

  it("does not show sector or logistics groups when packages are disabled", () => {
    const groups = buildEnterpriseNavigation({
      enabledModules: CORE_MODULES,
      permissions: ["*"],
      role: "admin",
    });

    expect(groups.some(group => group.id === "sectors")).toBe(false);
    expect(groups.some(group => group.id === "logistics")).toBe(false);
    expect(groups.some(group => group.items.length === 0)).toBe(false);
  });

  it("requires dashboard permission for the command-center entry", () => {
    expect(pathsFor(CORE_MODULES, [])).not.toContain("/");
    expect(pathsFor(CORE_MODULES, ["dashboard"])).toContain("/");
  });

  it("requires user permission in addition to package activation", () => {
    const enabled: ModuleCode[] = [...CORE_MODULES, "logistics"];
    expect(pathsFor(enabled, [])).not.toContain("/logistics/shipments");
    expect(pathsFor(enabled, ["fleet"])).toContain("/logistics/shipments");
    expect(pathsFor(enabled, ["fleet"])).not.toContain("/logistics/tracking");
    expect(pathsFor(enabled, ["fleet", "tracking"])).toContain("/logistics/tracking");
  });

  it("uses independent sector routes", () => {
    const enabled: ModuleCode[] = [...CORE_MODULES, "manufacturing", "agriculture", "construction", "retail"];
    const paths = pathsFor(enabled, ["*"], "admin");

    expect(paths).toContain("/sectors/manufacturing");
    expect(paths).toContain("/sectors/agriculture");
    expect(paths).toContain("/projects");
    expect(paths).toContain("/retail");
  });

  it("reserves multi-tenant package management for the platform owner", () => {
    const regularPaths = pathsFor(CORE_MODULES, ["admin"], "user");
    const tenantAdminPaths = pathsFor(CORE_MODULES, ["*"], "admin", false);
    const ownerPaths = pathsFor(MODULE_CODES, ["*"], "admin", true);

    expect(regularPaths).not.toContain("/admin/modules");
    expect(tenantAdminPaths).not.toContain("/admin/modules");
    expect(ownerPaths).toContain("/admin/modules");
  });

  it("never renders global platform controls for a tenant administrator", () => {
    const tenantAdminPaths = pathsFor(CORE_MODULES, ["*"], "admin", false);
    const ownerPaths = pathsFor(MODULE_CODES, ["*"], "admin", true);

    for (const path of [
      "/admin/platform",
      "/admin/modules",
      "/admin/subscription-control",
      "/admin/command-center",
      "/command",
      "/admin/platform-monitor",
      "/admin/readiness-overview",
      "/admin/source-manager",
      "/admin/activity-log",
    ]) {
      expect(tenantAdminPaths).not.toContain(path);
      expect(ownerPaths).toContain(path);
    }
  });

  it("restores owner configuration entries while excluding tenant AI services", () => {
    const ownerPaths = pathsFor(MODULE_CODES, ["*"], "admin", true);

    expect(ownerPaths).not.toContain("/admin/agent-console");
    expect(ownerPaths).toContain("/settings/ai-providers");
    expect(ownerPaths).toContain("/settings/microsoft-oauth");
    expect(ownerPaths).not.toContain("/sectors/ai");
  });

  it("never renders tenant operational destinations inside the platform-owner shell", () => {
    const ownerPaths = pathsFor(MODULE_CODES, ["*"], "admin", true);

    expect(ownerPaths).toContain("/admin/platform");
    expect(ownerPaths).toContain("/admin/modules");
    expect(ownerPaths).not.toContain("/");
    expect(ownerPaths).not.toContain("/workspace");
    expect(ownerPaths).not.toContain("/crm");
    expect(ownerPaths).not.toContain("/accounting");
    expect(ownerPaths).not.toContain("/inventory");
    expect(ownerPaths).not.toContain("/retail");
    expect(ownerPaths).not.toContain("/logistics/shipments");
    expect(ownerPaths).not.toContain("/admin/users");
    expect(ownerPaths).not.toContain("/admin/roles");
    expect(ownerPaths).not.toContain("/admin/audit-log");
  });

  it("shows a focused factory shell instead of the full platform catalogue", () => {
    const groups = buildEnterpriseNavigation({
      activityTemplate: "FACTORY",
      enabledModules: MODULE_CODES,
      permissions: ["*"],
      role: "admin",
      isPlatformOwner: false,
    });
    const paths = groups.flatMap(group => group.items).map(item => item.path);

    expect(groups.map(group => group.id)).toEqual([
      "factory-operations",
      "factory-intelligence",
      "factory-management",
    ]);

    for (const path of [
      "/",
      "/sectors/manufacturing",
      "/inventory",
      "/warehouse/purchase-orders",
      "/advisor",
      "/sectors/ai",
      "/automation-center",
      "/monitoring",
      "/monitoring/cameras",
      "/integrations",
      "/hr",
      "/hr/payroll",
      "/locations",
      "/reports",
    ]) {
      expect(paths).toContain(path);
    }

    for (const unrelated of [
      "/workspace",
      "/crm",
      "/projects",
      "/retail",
      "/logistics/shipments",
      "/sectors/agriculture",
      "/documents",
      "/admin/users",
      "/admin/roles",
    ]) {
      expect(paths).not.toContain(unrelated);
    }
  });

});
