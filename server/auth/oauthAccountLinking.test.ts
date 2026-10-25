import assert from "node:assert/strict";
import test from "node:test";
import { isEligibleForVerifiedOAuthLink } from "./oauthAccountLinking.ts";

test("permits first link of a pre-provisioned active account", () => {
  assert.equal(
    isEligibleForVerifiedOAuthLink({
      status: "active",
      oauthProvider: null,
      oauthProviderId: null,
    }),
    true,
  );
});

test("reproduces and rejects cross-provider replacement by matching email", () => {
  assert.equal(
    isEligibleForVerifiedOAuthLink({
      status: "active",
      oauthProvider: "google",
      oauthProviderId: "google-directory-subject",
    }),
    false,
  );
});

test("rejects half-bound and inactive accounts", () => {
  assert.equal(
    isEligibleForVerifiedOAuthLink({
      status: "active",
      oauthProvider: "microsoft",
      oauthProviderId: null,
    }),
    false,
  );
  assert.equal(
    isEligibleForVerifiedOAuthLink({
      status: "suspended",
      oauthProvider: null,
      oauthProviderId: null,
    }),
    false,
  );
});
