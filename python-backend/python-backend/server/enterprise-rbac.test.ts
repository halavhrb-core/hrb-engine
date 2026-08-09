import { describe, expect, it } from "vitest";
import { getModuleForRoute, getUserPermissions, hasAnyPermission, hasPermission, RBAC_MODULES } from "./auth/rbac";

describe("enterprise RBAC route mapping", () => {
  it("maps physical locations independently from sectors", () => {
    expect(getModuleForRoute("/locations")).toBe("locations");
    expect(getModuleForRoute("/locations/branches")).toBe("locations");
    expect(getModuleForRoute("/locations/warehouses")).toBe("locations");
    expect(getModuleForRoute("/locations/factories")).toBe("manufacturing");
    expect(getModuleForRoute("/locations/farms")).toBe("agriculture");
    expect(getModuleForRoute("/locations/stores")).toBe("retail");
  });

  it("maps the canonical sector routes", () => {
    expect(getModuleForRoute("/sectors/manufacturing")).toBe("manufacturing");
    expect(getModuleForRoute("/sectors/agriculture")).toBe("agriculture");
    expect(getModuleForRoute("/projects/contracts")).toBe("projects");
    expect(getModuleForRoute("/retail/pos")).toBe("retail");
  });

  it("keeps logistics as a service permission boundary", () => {
    expect(getModuleForRoute("/logistics/shipments")).toBe("fleet");
    expect(getModuleForRoute("/logistics/tracking")).toBe("tracking");
  });

  it("maps package management to the admin permission boundary", () => {
    expect(getModuleForRoute("/admin/modules")).toBe("admin");
  });

  it("grants the signed platform-admin role only the explicit permission catalog", async () => {
    await expect(getUserPermissions("admin", "tenant-without-seed")).resolves.toEqual([...RBAC_MODULES]);
  });

  it("rejects wildcard and unknown permission names", () => {
    expect(hasPermission(["*"], "admin")).toBe(false);
    expect(hasPermission(["future-module"], "future-module")).toBe(false);
    expect(hasPermission(["admin"], "admin")).toBe(true);
    expect(hasAnyPermission(["*"], ["admin"])).toBe(false);
    expect(hasAnyPermission(["future-module"], ["future-module"])).toBe(false);
    expect(hasAnyPermission(["reports"], ["admin", "reports"])).toBe(true);
  });

  it("fails closed for unknown paths", () => {
    expect(getModuleForRoute("/unregistered-module/page")).toBe("unknown");
  });
});
