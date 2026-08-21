import { describe, expect, it } from "vitest";
import { CORE_MODULES, resolveEnabledModules } from "./enterprise-modules";

describe("tenant package defaults", () => {
  it("does not grant service packages to BURQ when no subscription package is configured", () => {
    expect(resolveEnabledModules({}, "BURQ")).toEqual(CORE_MODULES);
    expect(resolveEnabledModules({}, "burq-ghaith")).toEqual(CORE_MODULES);
  });

  it("requires explicit configuration before logistics or monitoring become enabled", () => {
    const enabled = resolveEnabledModules({
      enterprise: { enabledModules: ["logistics", "monitoring"] },
    }, "some-tenant");

    expect(enabled).toContain("logistics");
    expect(enabled).toContain("monitoring");
  });
});
