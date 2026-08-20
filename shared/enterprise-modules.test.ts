import { describe, expect, it } from "vitest";
import {
  CORE_MODULES,
  normalizeEnabledModules,
  resolveEnabledModules,
} from "./enterprise-modules";

describe("enterprise module registry", () => {
  it("keeps the complete ERP core enabled", () => {
    const enabled = normalizeEnabledModules([]);
    CORE_MODULES.forEach(module => expect(enabled).toContain(module));
  });

  it("enables logistics and monitoring for the existing BURQ tenant by default", () => {
    const enabled = resolveEnabledModules(null, "BURQ");
    expect(enabled).toContain("logistics");
    expect(enabled).toContain("monitoring");
  });

  it("keeps logistics enabled for the canonical burq-ghaith tenant when legacy settings are empty", () => {
    const enabled = resolveEnabledModules({}, "burq-ghaith");
    expect(enabled).toContain("logistics");
    expect(enabled).toContain("monitoring");
  });

  it("does not force logistics onto a generic tenant", () => {
    const enabled = resolveEnabledModules(null, "GENERIC");
    expect(enabled).not.toContain("logistics");
    expect(enabled).not.toContain("manufacturing");
    expect(enabled).not.toContain("agriculture");
  });

  it("reads nested tenant settings and ignores unknown module names", () => {
    const enabled = resolveEnabledModules({
      enterprise: { enabledModules: ["retail", "agriculture", "not-a-real-module"] },
    });

    expect(enabled).toContain("retail");
    expect(enabled).toContain("agriculture");
    expect(enabled).not.toContain("not-a-real-module");
    CORE_MODULES.forEach(module => expect(enabled).toContain(module));
  });

  it("accepts legacy JSON string settings without throwing", () => {
    const enabled = resolveEnabledModules(
      JSON.stringify({ enabledModules: ["construction"] }),
      "GENERIC",
    );
    expect(enabled).toContain("construction");
  });
});
