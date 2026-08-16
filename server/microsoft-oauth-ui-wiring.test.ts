import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("Microsoft OAuth administration UI", () => {
  it("exposes the server-side credential probe without accepting or rendering a secret", () => {
    const source = readFileSync(
      resolve(__dirname, "../client/src/pages/settings/MicrosoftOAuthPage.tsx"),
      "utf8",
    );

    expect(source).toContain("trpc.msOAuth.verifyCredential.useMutation");
    expect(source).toContain("verifyCredentialMut.mutate()");
    expect(source).toContain("فحص الاعتماد المحفوظ");
    expect(source).not.toContain('name="client_secret"');
    expect(source).not.toContain('type="password"');
  });
});
