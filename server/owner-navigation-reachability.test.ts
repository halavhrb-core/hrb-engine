import { describe, expect, it } from "vitest";
import { buildEnterpriseNavigation } from "../client/src/navigation/enterpriseNavigation";
import { MODULE_CODES } from "../shared/enterprise-modules";

const paths = (owner: boolean) => buildEnterpriseNavigation({ enabledModules: MODULE_CODES, permissions: ["admin", "settings"], role: "admin", isPlatformOwner: owner }).flatMap(group => group.items.map(item => item.path));
describe("owner navigation discoverability", () => {
  it("exposes existing owner destinations without granting tenant operational access", () => {
    expect(paths(true)).toEqual(expect.arrayContaining(["/admin/tenants", "/settings/ai-providers", "/settings/microsoft-oauth", "/admin/platform", "/admin/platform-monitor"]));
    expect(paths(true)).not.toContain("/sectors/manufacturing");
  });
  it("keeps global destinations out of tenant administrators' menus", () => {
    for (const path of ["/admin/tenants", "/settings/ai-providers", "/settings/microsoft-oauth"]) expect(paths(false)).not.toContain(path);
  });
  it("does not surface settings when the server has not enabled its module", () => {
    const result = buildEnterpriseNavigation({ enabledModules: ["admin"], permissions: ["admin"], role: "admin", isPlatformOwner: true }).flatMap(group => group.items.map(item => item.path));
    expect(result).not.toContain("/settings/ai-providers");
  });
});
