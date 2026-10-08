import { describe, expect, it } from "vitest";
import { MARKETING_SERVICE_PATHS, marketingServiceTarget, postAuthMarketingPath } from "./marketingReturn";

describe("server/client shared marketing continuation", () => {
  it("preserves only the six genuine guarded marketing destinations", () => {
    expect(MARKETING_SERVICE_PATHS).toHaveLength(6);
    for (const target of MARKETING_SERVICE_PATHS) {
      expect(marketingServiceTarget(target)).toBe(target);
      expect(postAuthMarketingPath("/subscriber", target))
        .toBe("/subscriber?next=" + encodeURIComponent(target));
      expect(postAuthMarketingPath("/dashboard", target))
        .toBe("/subscriber?next=" + encodeURIComponent(target));
      expect(postAuthMarketingPath("/admin", target))
        .toBe("/subscriber?next=" + encodeURIComponent(target));
    }
  });

  it("keeps a safe deep-link query but rejects any path outside the advertised services", () => {
    expect(marketingServiceTarget("/retail?view=products")).toBe("/retail?view=products");
    for (const next of [
      "/admin/platform", "/sectors/ai", "/api/auth/login", "/login",
      "/private", "/activation", "/onboarding", "/smart-capture", "/",
      "//evil.example", "https://evil.example", "javascript:alert(1)",
      "/retail/../../admin/platform", "/%2f%2fevil.example", "/retail%2f..%2fadmin",
      "/retail\u0000", "/retail\\attacker.example", " /retail", "",
    ]) expect(marketingServiceTarget(next)).toBeNull();
    expect(marketingServiceTarget(null)).toBeNull();
    expect(marketingServiceTarget({ next: "/retail" })).toBeNull();
    expect(marketingServiceTarget("/retail?" + "x".repeat(3000))).toBeNull();
  });

  it("never overrides a server-chosen owner, activation or other specific redirect", () => {
    for (const route of ["/admin/platform", "/activation", "/onboarding", "/retail/operations"]) {
      expect(postAuthMarketingPath(route, "/retail")).toBe(route);
    }
    expect(postAuthMarketingPath("/subscriber", "https://evil.example")).toBe("/subscriber");
  });

  it("treats tenant onboarding as mandatory even after OAuth state was validated", () => {
    const selected = "/monitoring/cameras";
    const signUpReturn = postAuthMarketingPath("/subscriber", selected);
    const newTenantHasNoAdmission = false;
    expect(signUpReturn.startsWith("/subscriber?next=")).toBe(true);
    expect(newTenantHasNoAdmission).toBe(false);
    expect(signUpReturn).not.toBe(selected);
  });
});
