import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildMicrosoftAuthorizationUrl,
  canonicalMicrosoftRedirectUri,
  microsoftAuthority,
  microsoftOAuthReadinessMessage,
  MICROSOFT_CONSUMER_TENANT_ID,
  validateMicrosoftProviderConfig,
  validateMicrosoftTokenTenant,
} from "./microsoftOAuthPolicy";

const config = {
  clientId: "11111111-1111-4111-8111-111111111111",
  tenantAzureId: "22222222-2222-4222-8222-222222222222",
  redirectUri: "https://hrb.it.com/api/auth/microsoft/callback",
  scopes: "openid profile email User.Read",
  isEnabled: true,
  allowPersonalAccounts: true,
  allowOrgAccounts: true,
};

describe("Microsoft OAuth policy", () => {
  it("keeps login readiness reachable before authentication", () => {
    const routerSource = readFileSync(resolve(__dirname, "../routers/msOAuth.ts"), "utf8");
    expect(routerSource).toContain("getLoginUrl: openProcedure.query");
    expect(routerSource).not.toContain("getLoginUrl: publicProcedure.query");
  });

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

  it("describes malformed Microsoft configuration without echoing identifiers or secrets", () => {
    const invalidId = "copied-label-and-value";
    const blockers = validateMicrosoftProviderConfig(
      { ...config, clientId: invalidId },
      "https://hrb.it.com",
      true,
    );
    const message = microsoftOAuthReadinessMessage(blockers);

    expect(blockers).toContain("INVALID_CLIENT_ID");
    expect(message).toContain("Application (client) ID");
    expect(message).not.toContain(invalidId);
    expect(microsoftOAuthReadinessMessage([])).toBeNull();
  });

  it("selects authority from the permitted account classes", () => {
    expect(microsoftAuthority(config)).toBe("common");
    expect(microsoftAuthority({ ...config, allowPersonalAccounts: false })).toBe(config.tenantAzureId);
    expect(microsoftAuthority({ ...config, allowOrgAccounts: false })).toBe("consumers");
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
    expect(url.pathname).toBe("/common/oauth2/v2.0/authorize");
    expect(url.searchParams.get("state")).toBe("state-value");
    expect(url.searchParams.get("nonce")).toBe("nonce-value");
    expect(url.searchParams.get("code_challenge")).toBe("challenge-value");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
  });

  it("enforces the configured account classes after token validation", () => {
    expect(validateMicrosoftTokenTenant(config, MICROSOFT_CONSUMER_TENANT_ID)).toBeNull();
    expect(validateMicrosoftTokenTenant(config, "33333333-3333-4333-8333-333333333333")).toBeNull();
    expect(
      validateMicrosoftTokenTenant({ ...config, allowPersonalAccounts: false }, MICROSOFT_CONSUMER_TENANT_ID),
    ).toBe("PERSONAL_ACCOUNT_NOT_ALLOWED");
    expect(
      validateMicrosoftTokenTenant(
        { ...config, allowPersonalAccounts: false },
        "33333333-3333-4333-8333-333333333333",
      ),
    ).toBe("MICROSOFT_TENANT_MISMATCH");
  });
});
