import { describe, it, expect } from "vitest";
import { scopedActivityModules } from "./auth/tenantActivity";
import { buildEnterpriseNavigation } from "../client/src/navigation/enterpriseNavigation";
import { MODULE_CODES } from "../shared/enterprise-modules";
describe("saved activity boundaries", () => {
  it("factory excludes retail, farm, offices, unrelated HR and fleet despite all packages enabled", () => {
    const modules = scopedActivityModules(MODULE_CODES, "FACTORY");
    expect(modules).toContain("manufacturing"); expect(modules).toContain("inventory");
    for (const module of ["retail", "agriculture", "construction", "hr", "office_services", "logistics"]) expect(modules).not.toContain(module);
  });
  it("supermarket includes POS and inventory while excluding factories, farms and projects", () => {
    const modules = scopedActivityModules(MODULE_CODES, "SUPERMARKET_GROCERY");
    expect(modules).toContain("retail"); expect(modules).toContain("inventory");
    for (const module of ["manufacturing", "agriculture", "construction", "office_services"]) expect(modules).not.toContain(module);
  });
  it("supermarket workspace never exposes spare parts or platform owner controls", () => {
    const items = buildEnterpriseNavigation({ activityTemplate: "SUPERMARKET_GROCERY", enabledModules: scopedActivityModules(MODULE_CODES, "SUPERMARKET_GROCERY"), permissions: ["*"], role: "admin", isPlatformOwner: false }).flatMap(group => group.items);
    expect(items.some(item => item.id === "retail")).toBe(true);
    expect(items.some(item => item.id === "spare-parts" || item.platformOwnerOnly)).toBe(false);
  });
  it("never grants unentitled modules or expands activity from legacy all-on flags", () => {
    expect(scopedActivityModules(["dashboard", "inventory"], "FACTORY", { hrEnabled: true })).toEqual(["dashboard", "inventory"]);
    const modules = scopedActivityModules(MODULE_CODES, "FACTORY", { hrEnabled: true, posEnabled: true, fleetEnabled: true, deliveryEnabled: true });
    for (const module of ["hr", "retail", "logistics"]) expect(modules).not.toContain(module);
  });
});
