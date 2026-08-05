import { describe, expect, it } from "vitest";
import {
  buildMicrosoftAuthorizationUrl,
  canonicalMicrosoftRedirectUri,
  validateMicrosoftProviderConfig,
} from "./microsoftOAuthPolicy";

const config = {
  clientId: "11111111-1111-4111-8111-111111111111",
  tenantAzureId: "22222222-2222-4222-8222-222222222222",
  redirectUri: "https://hrb.it.com/api/auth/microsoft/callback",
  scopes: "openid profile email User.Read",
  isEnabled: true,
};

describe("Microsoft OAuth policy", () => {
  it("pins callback to the configured application origin", () => {
    expect(canonicalMicrosoftRedirectUri("https://hrb.it.com/anything?x=1")).toBe(
      "https://hrb.it.com/api/auth/microsoft/callback",
    );
    expect(
      validateMicrosoftProviderConfig(
        { ...config, redirectUri: "https://attacker.example/callback" },
        "https://hrb.it.com",
        true,
      ),
    ).toContain("INVALID_REDIRECT_URI");
  });

  it("refuses readiness without the server-side secret", () => {
    expect(validateMicrosoftProviderConfig(config, "https://hrb.it.com", false)).toEqual([
      "MISSING_MICROSOFT_CLIENT_SECRET",
    ]);
  });

  it("creates a complete authorization-code PKCE request", () => {
    const url = new URL(
      buildMicrosoftAuthorizationUrl(config, {
        state: "state-value",
        nonce: "nonce-value",
        codeChallenge: "challenge-value",
      }),
    );
    expect(url.origin).toBe("https://login.microsoftonline.com");
    expect(url.searchParams.get("state")).toBe("state-value");
    expect(url.searchParams.get("nonce")).toBe("nonce-value");
    expect(url.searchParams.get("code_challenge")).toBe("challenge-value");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
  });

  it("rejects an incomplete transaction instead of returning a fake URL", () => {
    expect(() =>
      buildMicrosoftAuthorizationUrl(config, {
        state: "",
        nonce: "nonce-value",
        codeChallenge: "challenge-value",
      }),
    ).toThrow("incomplete");
  });
});
