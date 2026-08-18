import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(resolve(__dirname, "..", path), "utf8");

describe("sovereign bridge and intake UI", () => {
  it("does not present seeded integrations as live health", () => {
    const source = read("client/src/pages/owner/system/BridgesPage.tsx");
    expect(source).not.toContain("sessionStorage.getItem");
    expect(source).not.toContain("/api/integrations/status");
    expect(source).not.toContain('status: "ENABLED"');
    expect(source).toContain("سجل سيادي ثابت");
  });

  it("uses the canonical server-backed owner admission contract", () => {
    const source = read("client/src/components/OnboardingWizardV56.tsx");
    expect(source).not.toContain("/dashboard/onboarding/");
    expect(source).not.toContain("api.post(");
    expect(source).toContain("trpc.ownerAdmission.saveDraft");
    expect(source).toContain("trpc.ownerAdmission.submitDraft");
    expect(source).toContain("trpc.ownerAdmission.grantSelf");
  });
});
