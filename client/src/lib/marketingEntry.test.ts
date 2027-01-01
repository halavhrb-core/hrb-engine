import { describe, expect, it } from "vitest";
import { resolveMarketingReturnTarget } from "./marketingEntry";

const origin = "https://hrb.it.com";

describe("HRB marketing destination after authentication", () => {
  it("takes a visitor to the real intended workspace after a generic login", () => {
    expect(resolveMarketingReturnTarget("/dashboard", "/accounting", origin)).toBe("/accounting");
    expect(resolveMarketingReturnTarget("/dashboard", "/retail?view=products", origin)).toBe("/retail?view=products");
    expect(resolveMarketingReturnTarget("/dashboard", "/automation-center", origin)).toBe("/automation-center");
  });

  it("preserves the backend's specific onboarding or tenant redirect", () => {
    expect(resolveMarketingReturnTarget("/activation", "/accounting", origin)).toBe("/activation");
    expect(resolveMarketingReturnTarget("/admin/platform", "/retail", origin)).toBe("/admin/platform");
  });

  it("rejects paths which normalize to a protocol-relative URL", () => {
    expect(resolveMarketingReturnTarget("/dashboard", "/a/..//example.org", origin)).toBe("/dashboard");
    expect(resolveMarketingReturnTarget("/a/..//example.org", null, origin)).toBe("/dashboard");
  });

  it("rejects external, protocol-relative, malformed and missing return targets", () => {
    expect(resolveMarketingReturnTarget("/dashboard", "https://evil.test", origin)).toBe("/dashboard");
    expect(resolveMarketingReturnTarget("/dashboard", "//evil.test", origin)).toBe("/dashboard");
    expect(resolveMarketingReturnTarget("/dashboard", undefined, origin)).toBe("/dashboard");
    expect(resolveMarketingReturnTarget("/dashboard", {}, origin)).toBe("/dashboard");
  });

  it("never redirects a signed-in person back into auth or backend APIs", () => {
    expect(resolveMarketingReturnTarget("/dashboard", "/login", origin)).toBe("/dashboard");
    expect(resolveMarketingReturnTarget("/dashboard", "/login?mode=signup", origin)).toBe("/dashboard");
    expect(resolveMarketingReturnTarget("/dashboard", "/api/auth/me", origin)).toBe("/dashboard");
  });

  it("leaves harmless public paths unchanged under same-origin checks", () => {
    expect(resolveMarketingReturnTarget("/dashboard", "/privacy", origin)).toBe("/privacy");
  });
});
