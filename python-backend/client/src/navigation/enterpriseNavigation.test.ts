import { describe, expect, it } from "vitest";
import { CORE_MODULES, type ModuleCode } from "@shared/enterprise-modules";
import { buildEnterpriseNavigation } from "./enterpriseNavigation";

function pathsFor(enabledModules: readonly ModuleCode[], permissions: readonly string[], role = "user") {
  return buildEnterpriseNavigation({ enabledModules, permissions, role })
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

  it("exposes package management only to administrators", () => {
    const regularPaths = pathsFor(CORE_MODULES, ["admin"], "user");
    const adminPaths = pathsFor(CORE_MODULES, ["*"], "admin");

    expect(regularPaths).not.toContain("/admin/modules");
    expect(adminPaths).toContain("/admin/modules");
  });
});
