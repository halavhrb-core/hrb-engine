import { describe, expect, it } from "vitest";
import { CORE_MODULES, resolveEnabledModules } from "../shared/enterprise-modules";

describe("enterprise module normalization", () => {
  it("keeps every core capability enabled in the shared authority", () => {
    const enabled = resolveEnabledModules({ enabledModules: [] }, "burq-ghaith");
    for (const core of CORE_MODULES) expect(enabled).toContain(core);
  });

  it("maps persisted legacy names to the canonical route module codes", () => {
    const enabled = resolveEnabledModules({
      enabledModules: ["logistics", "projects", "integration", "spare_parts", "warehouse"],
    }, "burq-ghaith");
    expect(enabled).toEqual(expect.arrayContaining([
      "logistics",
      "construction",
      "integrations",
      "inventory",
    ]));
    expect(enabled).not.toContain("projects");
  });
});
