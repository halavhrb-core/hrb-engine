import { describe, expect, it } from "vitest";
import { resolveMarketingReturnTarget } from "./marketingEntry";
import { MARKETING_SERVICE_PATHS } from "@shared/marketingReturn";

const origin = "https://hrb.it.com";
const gate = (path: string) => "/subscriber?next=" + encodeURIComponent(path);

describe("HRB marketing destination after authentication", () => {
  it("preserves every real guarded marketing card after both generic login and new-account signup", () => {
    for (const target of MARKETING_SERVICE_PATHS) {
      expect(resolveMarketingReturnTarget("/dashboard", target, origin)).toBe(gate(target));
      expect(resolveMarketingReturnTarget("/subscriber", target, origin)).toBe(gate(target));
      expect(resolveMarketingReturnTarget("/admin", target, origin)).toBe(gate(target));
    }
    expect(resolveMarketingReturnTarget("/subscriber", "/retail?view=products", origin))
      .toBe(gate("/retail?view=products"));
  });

  it("keeps the backend's privileged or explicit destination unchanged", () => {
    expect(resolveMarketingReturnTarget("/activation", "/retail", origin)).toBe("/activation");
    expect(resolveMarketingReturnTarget("/admin/platform", "/retail", origin)).toBe("/admin/platform");
  });

  it("fails closed for invalid and unapproved destinations", () => {
    for (const value of ["https://evil.test", "//evil.test", "/api/auth/me", "/login",
      "/admin/platform", "/sectors/ai", "/privacy", "/%2f%2fevil.test", "/retail\\\\evil.test"]) {
      expect(resolveMarketingReturnTarget("/dashboard", value, origin)).toBe("/dashboard");
    }
    expect(resolveMarketingReturnTarget("/dashboard", undefined, origin)).toBe("/dashboard");
    expect(resolveMarketingReturnTarget("/dashboard", {}, origin)).toBe("/dashboard");
  });

  it("does not convert a missing destination into an onboarding bypass", () => {
    expect(resolveMarketingReturnTarget("/subscriber", undefined, origin)).toBe("/subscriber");
  });
});
