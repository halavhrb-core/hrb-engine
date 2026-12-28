import { describe, expect, it } from "vitest";
import { CORE_MODULES, MODULE_CODES, type ModuleCode } from "@shared/enterprise-modules";
import { serviceForProvider } from "@shared/integration-fabric";
import { getIntegrationCatalogEntry } from "@shared/integration-catalog";
import { ENTERPRISE_NAVIGATION, buildEnterpriseNavigation, findNavigationTitle } from "./enterpriseNavigation";

function pathsFor(
  enabledModules: readonly ModuleCode[],
  permissions: readonly string[],
  role = "user",
  isPlatformOwner = false,
  activityTemplate?: string,
) {
  return buildEnterpriseNavigation({ enabledModules, permissions, role, isPlatformOwner, activityTemplate })
    .flatMap(group => group.items)
    .map(item => item.path);
}

describe("enterprise navigation", () => {
  it("contains no duplicate navigation ids or destination paths", () => {
    const items = ENTERPRISE_NAVIGATION.flatMap(group => group.items);
    const ids = items.map(item => item.id);
    const paths = items.map(item => item.path);

    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it("advertises one canonical destination for each service and hides placeholders", () => {
    const paths = pathsFor(MODULE_CODES, ["*"], "admin", false);

    for (const alias of ["/sectors/accounting", "/sectors/inventory", "/sectors/warehouse"]) {
      expect(paths).not.toContain(alias);
    }
    for (const placeholder of ["/crm/quotations", "/accounting/fixed-assets"]) {
      expect(paths).not.toContain(placeholder);
    }
    expect(paths.filter(path => path === "/accounting")).toHaveLength(1);
    expect(paths.filter(path => path === "/inventory")).toHaveLength(1);
  });

  it("offers one internal destination per Business capability within each tenant's grants", () => {
    const destinations = [
      ["dashboard", "/", "لوحة الوصول"],
      ["monitoring", "/monitoring/cameras", "المنشآت والكاميرات التجارية"],
      ["accounting", "/accounting", "مركز القيادة المالي"],
    ] as const;

    for (const [grant, path, label] of destinations) {
      const items = buildEnterpriseNavigation({
        enabledModules: MODULE_CODES,
        permissions: [grant],
        role: "user",
      }).flatMap(group => group.items);
      expect(items.filter(item => item.path === path).map(item => item.label)).toEqual([label]);
      expect(pathsFor(MODULE_CODES, [])).not.toContain(path);
      expect(pathsFor(MODULE_CODES.filter(code => code !== grant), ["*"])).not.toContain(path);
      expect(pathsFor(MODULE_CODES, ["*"], "admin", true)).not.toContain(path);
    }
    const groups = buildEnterpriseNavigation({ enabledModules: CORE_MODULES, permissions: ["dashboard"] });
    expect(findNavigationTitle(groups, "/dashboard")).toBe("لوحة الوصول");
    expect(findNavigationTitle([], "/dashboard")).toBe("مَدار الأعمال");
    const allPaths = pathsFor(MODULE_CODES, ["*"], "admin");
    expect(allPaths.every(path => path.startsWith("/") && !path.startsWith("//"))).toBe(true);
    expect(allPaths).not.toContain("/agri");
    expect(allPaths).not.toContain("/locations/farms");
  });

  it("never brings Farms back through historical grants, role or activity metadata", () => {
    for (const owner of [true, false]) {
      const paths = pathsFor(MODULE_CODES, ["*"], "admin", owner, "FARM_AGRICULTURE");
      expect(paths).not.toContain("/sectors/agriculture");
      expect(paths).not.toContain("/locations/farms");
      expect(paths).not.toContain("/agri");
    }
    expect(pathsFor(["agriculture"], ["agriculture"])).toEqual([]);
  });

  it("uses enabled services as the customer presentation authority", () => {
    const enabled: ModuleCode[] = [...CORE_MODULES, "manufacturing", "retail", "monitoring"];
    const factoryClassified = pathsFor(enabled, ["*"], "admin", false, "FACTORY");
    const storeClassified = pathsFor(enabled, ["*"], "admin", false, "SUPERMARKET_GROCERY");

    expect(factoryClassified).toEqual(storeClassified);
    expect(factoryClassified).toContain("/sectors/manufacturing");
    expect(factoryClassified).toContain("/retail");
    expect(factoryClassified).toContain("/monitoring");
  });

  it("never advertises known non-operational destinations", () => {
    const paths = pathsFor(MODULE_CODES, ["*"], "admin", false);
    expect(paths).not.toContain("/insurance");
    expect(paths).not.toContain("/live");
  });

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

  it("does not show optional service groups when packages are disabled", () => {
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
    expect(pathsFor(enabled, ["tracking"])).not.toContain("/logistics/tracking");
    expect(pathsFor(CORE_MODULES, ["fleet", "tracking"])).not.toContain("/logistics/tracking");
    expect(pathsFor(enabled, ["fleet", "tracking"])).toContain("/logistics/tracking");
    expect(pathsFor(enabled, ["*"], "admin", true)).not.toContain("/logistics/tracking");
  });

  it("keeps Salla and Zid with retail and the permission-gated connection center", () => {
    const enabled: ModuleCode[] = ["retail", "integrations"];
    const paths = pathsFor(enabled, ["retail", "integrations"]);
    expect(paths).toContain("/integrations");
    expect(paths).toContain("/retail");
    expect(pathsFor(enabled, ["retail"])).not.toContain("/integrations");
    expect(pathsFor(enabled, ["integrations"])).not.toContain("/retail");
    for (const provider of ["salla", "zid"]) {
      expect(serviceForProvider(provider)).toMatchObject({
        module: "retail", permission: "retail", nativePath: "/retail",
      });
      expect(getIntegrationCatalogEntry(provider)).toMatchObject({
        sector: "RETAIL", workspacePath: "/retail", requiresProviderContract: true,
      });
    }
  });

  it("uses independent optional service routes", () => {
    const enabled: ModuleCode[] = [...CORE_MODULES, "manufacturing", "agriculture", "construction", "retail"];
    const paths = pathsFor(enabled, ["*"], "admin");

    expect(paths).toContain("/sectors/manufacturing");
    expect(paths).not.toContain("/sectors/agriculture");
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

  it("publishes one command center and five distinct owner tab icons", () => {
    const items = buildEnterpriseNavigation({
      enabledModules: MODULE_CODES, permissions: ["*"], role: "admin", isPlatformOwner: true,
    }).flatMap(group => group.items);
    const paths = items.map(item => item.path);
    expect(paths).toContain("/command");
    expect(paths).not.toContain("/admin/command-center");
    const icons = ["platform-owner", "owner-elias", "platform-tenants", "root-command", "platform-monitor"]
      .map(id => items.find(item => item.id === id)?.tabIcon);
    expect(icons.every(Boolean)).toBe(true);
    expect(new Set(icons).size).toBe(5);
  });

  it("names the private manager only in the authorized owner menu", () => {
    const path = "/admin/agent-console";
    const owner = buildEnterpriseNavigation({
      enabledModules: ["admin"], permissions: ["admin"], role: "admin", isPlatformOwner: true,
    });
    const entries = owner.flatMap(group => group.items).filter(item => item.path === path);
    expect(entries.map(item => item.id)).toEqual(["owner-elias"]);
    expect(findNavigationTitle(owner, path)).toBe("إلياس");
    expect(pathsFor(MODULE_CODES, ["*"], "admin", false)).not.toContain(path);
    expect(pathsFor(MODULE_CODES, ["*"], "user", false)).not.toContain(path);
    expect(pathsFor(["settings"], ["*"], "admin", true)).not.toContain(path);
  });

  it("restores owner configuration entries while excluding tenant AI services", () => {
    const ownerPaths = pathsFor(MODULE_CODES, ["*"], "admin", true);

    expect(ownerPaths).toContain("/admin/agent-console");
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
});
