import { describe, it, expect } from "vitest";
import { scopedActivityModules } from "./auth/tenantActivity";
import { buildEnterpriseNavigation } from "../client/src/navigation/enterpriseNavigation";
import type { ModuleCode } from "../shared/enterprise-modules";

describe("internal business classification", () => {
  it("never removes explicitly enabled services", () => {
    const enabled: ModuleCode[] = ["dashboard", "inventory", "retail", "manufacturing", "logistics"];
    expect(scopedActivityModules(enabled, "FACTORY")).toEqual(enabled);
    expect(scopedActivityModules(enabled, "SUPERMARKET_GROCERY")).toEqual(enabled);
  });

  it("never adds services from a hidden classification", () => {
    const enabled: ModuleCode[] = ["dashboard", "inventory"];
    expect(scopedActivityModules(enabled, "FACTORY", { hrEnabled: true, fleetEnabled: true })).toEqual(enabled);
  });

  it("produces the same customer navigation for the same feature flags", () => {
    const enabled: ModuleCode[] = ["dashboard", "inventory", "retail", "monitoring", "settings", "admin"];
    const a = buildEnterpriseNavigation({ activityTemplate: "FACTORY", enabledModules: enabled, permissions: ["*"], role: "admin", isPlatformOwner: false });
    const b = buildEnterpriseNavigation({ activityTemplate: "SUPERMARKET_GROCERY", enabledModules: enabled, permissions: ["*"], role: "admin", isPlatformOwner: false });
    expect(a.flatMap(group => group.items).map(item => item.path)).toEqual(b.flatMap(group => group.items).map(item => item.path));
  });

  it("keeps platform-owner controls outside tenant navigation", () => {
    const enabled: ModuleCode[] = ["dashboard", "inventory", "retail", "monitoring", "settings", "admin"];
    const items = buildEnterpriseNavigation({ enabledModules: enabled, permissions: ["*"], role: "admin", isPlatformOwner: false }).flatMap(group => group.items);
    expect(items.some(item => item.platformOwnerOnly)).toBe(false);
  });
});
