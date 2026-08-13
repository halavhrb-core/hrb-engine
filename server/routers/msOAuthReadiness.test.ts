import { describe, expect, it } from "vitest";
import {
  canonicalMicrosoftRedirectUri,
  validateMicrosoftProviderConfig,
  type MicrosoftProviderConfig,
} from "../_core/microsoftOAuthPolicy";

/**
 * Contract tests for the login readiness classification.
 *
 * The public login screen must distinguish "not configured" from "configured
 * but switched off", because the operator action differs entirely between the
 * two. These tests lock the classification logic that the router applies, and
 * assert that no blocker code can leak a credential value.
 */

const PUBLIC_APP_URL = "https://hrb.it.com";

function completeConfig(overrides: Partial<MicrosoftProviderConfig> = {}): MicrosoftProviderConfig {
  return {
    clientId: "11111111-2222-4333-8444-555555555555",
    tenantAzureId: "66666666-7777-4888-8999-aaaaaaaaaaaa",
    redirectUri: canonicalMicrosoftRedirectUri(PUBLIC_APP_URL),
    scopes: "openid profile email User.Read",
    isEnabled: true,
    allowPersonalAccounts: false,
    allowOrgAccounts: true,
    ...overrides,
  };
}

/** Mirrors the classification the router performs, kept in one place. */
function classify(
  provider: MicrosoftProviderConfig | null,
  hasSecret: boolean,
): { reason: string; blockers: string[] } {
  if (!provider) return { reason: "configuration_incomplete", blockers: ["MISSING_CONFIGURATION"] };
  const blockers = validateMicrosoftProviderConfig(provider, PUBLIC_APP_URL, hasSecret);
  if (blockers.length) return { reason: "configuration_incomplete", blockers };
  if (!provider.isEnabled) return { reason: "provider_disabled", blockers: [] };
  return { reason: "ready", blockers: [] };
}

describe("microsoft login readiness classification", () => {
  it("marks an absent provider row as incomplete configuration, not as disabled", () => {
    expect(classify(null, true)).toEqual({
      reason: "configuration_incomplete",
      blockers: ["MISSING_CONFIGURATION"],
    });
  });

  it("separates a deliberate administrative shutdown from a broken configuration", () => {
    const result = classify(completeConfig({ isEnabled: false }), true);
    expect(result.reason).toBe("provider_disabled");
    expect(result.blockers).toHaveLength(0);
  });

  it("reports ready only when configuration is valid, enabled, and the secret exists", () => {
    expect(classify(completeConfig(), true).reason).toBe("ready");
  });

  it("refuses readiness when the server secret is absent even if the row is enabled", () => {
    const result = classify(completeConfig(), false);
    expect(result.reason).toBe("configuration_incomplete");
    expect(result.blockers).toContain("MISSING_MICROSOFT_CLIENT_SECRET");
  });

  it("rejects a redirect URI that does not match the canonical platform path", () => {
    const result = classify(
      completeConfig({ redirectUri: "https://hrb.it.com/api/auth/oauth/microsoft/callback" }),
      true,
    );
    expect(result.blockers).toContain("INVALID_REDIRECT_URI");
  });

  it("derives the canonical redirect URI from the public application URL", () => {
    expect(canonicalMicrosoftRedirectUri(PUBLIC_APP_URL)).toBe(
      "https://hrb.it.com/api/auth/microsoft/callback",
    );
  });

  it("never embeds a credential value inside any blocker code", () => {
    const secretLikeClientId = "SECRET-VALUE-SHOULD-NOT-LEAK";
    const result = classify(completeConfig({ clientId: secretLikeClientId }), true);
    expect(result.blockers).toContain("INVALID_CLIENT_ID");
    for (const code of result.blockers) {
      expect(code).not.toContain(secretLikeClientId);
    }
  });

  it("flags a configuration where every Microsoft account type is switched off", () => {
    const result = classify(
      completeConfig({ allowPersonalAccounts: false, allowOrgAccounts: false }),
      true,
    );
    expect(result.blockers).toContain("NO_ACCOUNT_TYPES_ENABLED");
  });
});
