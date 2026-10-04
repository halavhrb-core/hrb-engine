import { describe, it, expect } from "vitest";
import { scopedActivityModules } from "./auth/tenantActivity";
import { buildEnterpriseNavigation } from "../client/src/navigation/enterpriseNavigation";
import { MODULE_CODES } from "../shared/enterprise-modules";
describe("saved activity boundaries", () => {
  it("factory keeps its operational core while excluding unrelated sectors and fleet/POS", () => {
    const modules = scopedActivityModules(MODULE_CODES, "FACTORY");
    expect(modules).toEqual(expect.arrayContaining(["manufacturing", "crm", "inventory", "purchasing", "accounting", "hr", "locations", "monitoring", "maintenance", "alerts", "integrations", "reports"]));
    for (const module of ["retail", "agriculture", "construction", "office_services", "logistics"]) expect(modules).not.toContain(module);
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
  it("never grants unentitled modules or expands factory scope from legacy POS/fleet flags", () => {
    expect(scopedActivityModules(["dashboard", "inventory"], "FACTORY", { hrEnabled: true })).toEqual(["dashboard", "inventory"]);
    const modules = scopedActivityModules(MODULE_CODES, "FACTORY", { hrEnabled: true, posEnabled: true, fleetEnabled: true, deliveryEnabled: true });
    expect(modules).toContain("hr");
    for (const module of ["retail", "logistics"]) expect(modules).not.toContain(module);
  });
  it("factory navigation exposes the focused connected experience while hiding unrelated sectors", () => {
    const items = buildEnterpriseNavigation({ activityTemplate: "FACTORY", enabledModules: scopedActivityModules(MODULE_CODES, "FACTORY"), permissions: ["*"], role: "admin", isPlatformOwner: false }).flatMap(group => group.items);
    for (const id of ["dashboard", "manufacturing", "inventory", "purchasing", "warehouses", "maintenance", "locations", "tenant-advisor", "ai-business-services", "automation-center", "smart-capture", "monitoring-center", "cameras", "alerts", "integrations", "accounting", "hr", "payroll", "reports", "settings"]) {
      expect(items.some(item => item.id === id), id).toBe(true);
    }
    for (const id of ["workspace", "crm", "retail", "agriculture", "construction", "shipments", "fleet", "driver-app", "documents", "users", "roles"]) {
      expect(items.some(item => item.id === id), id).toBe(false);
    }
  });
});
