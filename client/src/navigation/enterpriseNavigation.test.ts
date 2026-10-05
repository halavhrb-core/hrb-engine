import { describe, expect, it } from "vitest";
import { CORE_MODULES, MODULE_CODES, type ModuleCode } from "@shared/enterprise-modules";
import {
  BUSINESS_ACTIVITY_IDS,
  businessActivityDashboardActionPaths,
  businessActivityPrimaryEntry,
  businessActivityPresentationModules,
} from "@shared/business-activities";
import { ENTERPRISE_NAVIGATION, buildEnterpriseNavigation } from "./enterpriseNavigation";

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

  it("keeps each activity presentation deduplicated and its primary action reachable", () => {
    for (const activity of BUSINESS_ACTIVITY_IDS) {
      const modules = businessActivityPresentationModules(activity);
      const dashboardActions = businessActivityDashboardActionPaths(activity);
      expect(new Set(modules).size).toBe(modules.length);
      expect(new Set(dashboardActions).size).toBe(dashboardActions.length);

      const groups = buildEnterpriseNavigation({
        enabledModules: MODULE_CODES,
        permissions: ["*"],
        role: "admin",
        isPlatformOwner: false,
        activityTemplate: activity,
      });
      const items = groups.flatMap(group => group.items);
      const ids = items.map(item => item.id);
      const paths = items.map(item => item.path);

      expect(new Set(ids).size, `duplicate ids for ${activity}`).toBe(ids.length);
      expect(new Set(paths).size, `duplicate paths for ${activity}`).toBe(paths.length);
      expect(paths, `primary action missing for ${activity}`).toContain(
        businessActivityPrimaryEntry(activity).path,
      );
    }
  });

  it("never re-advertises known non-operational destinations through an activity", () => {
    for (const activity of BUSINESS_ACTIVITY_IDS) {
      const paths = pathsFor(MODULE_CODES, ["*"], "admin", false, activity);
      expect(paths).not.toContain("/logistics/tracking");
      expect(paths).not.toContain("/insurance");
      expect(paths).not.toContain("/live");
    }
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
    // Tracking is intentionally not advertised until it has a verified live
    // provider and a result-producing implementation.
    expect(pathsFor(enabled, ["fleet", "tracking"])).not.toContain("/logistics/tracking");
  });

  it("uses independent sector routes", () => {
    const enabled: ModuleCode[] = [...CORE_MODULES, "manufacturing", "agriculture", "construction", "retail"];
    const paths = pathsFor(enabled, ["*"], "admin");

    expect(paths).toContain("/sectors/manufacturing");
    expect(paths).toContain("/sectors/agriculture");
    expect(paths).toContain("/projects");
    expect(paths).toContain("/retail");
  });

  it("shows tenant services only from the selected activity", () => {
    const all = MODULE_CODES;
    const supermarket = pathsFor(all, ["*"], "admin", false, "SUPERMARKET_GROCERY");
    const factory = pathsFor(all, ["*"], "admin", false, "FACTORY");
    const logistics = pathsFor(all, ["*"], "admin", false, "LOGISTICS");

    expect(supermarket).toContain("/retail");
    expect(supermarket).toContain("/inventory");
    expect(supermarket).not.toContain("/sectors/manufacturing");
    expect(supermarket).not.toContain("/sectors/agriculture");
    expect(supermarket).not.toContain("/logistics/shipments");

    expect(factory).toContain("/sectors/manufacturing");
    expect(factory).toContain("/monitoring");
    expect(factory).not.toContain("/retail");
    expect(factory).not.toContain("/sectors/agriculture");

    expect(logistics).toContain("/logistics/shipments");
    expect(logistics).not.toContain("/retail");
    expect(logistics).not.toContain("/sectors/manufacturing");
  });

  it("does not advertise connector-only or synthetic-result screens to tenant customers", () => {
    const tenantPaths = pathsFor(MODULE_CODES, ["*"], "admin", false, "LOGISTICS");

    expect(tenantPaths).not.toContain("/logistics/tracking");
    expect(tenantPaths).not.toContain("/insurance");
    expect(tenantPaths).not.toContain("/live");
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
});
