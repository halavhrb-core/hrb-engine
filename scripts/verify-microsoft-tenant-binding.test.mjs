import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const [router, adapters, accountLinking] = await Promise.all([
  readFile(new URL("../server/auth/router.ts", import.meta.url), "utf8"),
  readFile(new URL("../server/auth/oauth-adapters.ts", import.meta.url), "utf8"),
  readFile(new URL("../server/auth/oauthAccountLinking.ts", import.meta.url), "utf8"),
]);
const microsoftAdapter =
  adapters.match(/export class MicrosoftOAuth[\s\S]*?\/\/ APPLE Sign In/)?.[0]
  ?? "";

test("email fallback cannot replace a provider binding and claims it atomically", () => {
  assert.match(router, /isEligibleForVerifiedOAuthLink\(candidate\)/);
  assert.match(router, /isNull\(users\.oauthProvider\)/);
  assert.match(router, /isNull\(users\.oauthProviderId\)/);
  assert.match(router, /\.returning\(\)/);
  assert.match(router, /account_link_conflict/);
  assert.match(
    router,
    /const activeRows = await db[\s\S]*eq\(users\.status, "active"\)[\s\S]*\.returning\(\)/,
  );
  assert.match(accountLinking, /account\.oauthProvider === null/);
  assert.match(accountLinking, /account\.oauthProviderId === null/);
});

test("the browser transaction is host-only, provider-bound and single-use", () => {
  assert.match(router, /OAUTH_STATE_COOKIE/);
  assert.match(router, /JSON\.stringify\(\{ state, codeVerifier, nonce, provider \}\)/);
  assert.match(router, /provider !== savedProvider/);
  assert.match(router, /clearCookie\(OAUTH_STATE_COOKIE/);
});

test("Microsoft authorization and callback carry the same nonce", () => {
  assert.match(router, /microsoftOAuth\.getAuthUrl\(state, codeVerifier, nonce\)/);
  assert.match(router, /microsoftOAuth\.handleCallback\([\s\S]*code,[\s\S]*codeVerifier,[\s\S]*nonce/);
  assert.match(adapters, /params\.set\("nonce", nonce\)|nonce,/);
  assert.match(adapters, /validateMicrosoftIdentityClaims\([\s\S]*expectedNonce/);
});

test("Microsoft configuration fails closed without an exact tenant", () => {
  assert.match(microsoftAdapter, /normalizeMicrosoftTenantId\(process\.env\.MICROSOFT_TENANT_ID\) \|\| ""/);
  assert.match(microsoftAdapter, /this\.config\.clientSecret[\s\S]*&& this\.tenantId/);
  assert.doesNotMatch(microsoftAdapter, /MICROSOFT_TENANT_ID \|\| "common"/);
});

test("Microsoft configuration fails closed without an Entra app id and exact HTTPS callback origin", () => {
  assert.match(microsoftAdapter, /normalizeMicrosoftClientId\(process\.env\.MICROSOFT_CLIENT_ID\)/);
  assert.match(microsoftAdapter, /normalizeMicrosoftRedirectUri\(process\.env\.APP_URL\)/);
  assert.match(microsoftAdapter, /clientId: clientId \|\| ""/);
  assert.match(microsoftAdapter, /redirectUri: redirectUri \|\| ""/);
  assert.match(microsoftAdapter, /this\.config\.redirectUri/);
  assert.doesNotMatch(microsoftAdapter, /redirectUri: `\$\{process\.env\.APP_URL \|\| ""\}/);
});

test("the ID token and Graph object are cryptographically and structurally joined", () => {
  assert.match(adapters, /jwtVerify\(tokens\.id_token, microsoftJwks/);
  assert.match(adapters, /audience: this\.config\.clientId/);
  assert.match(adapters, /issuer,/);
  assert.match(adapters, /normalizeMicrosoftObjectId\(profile\.id\)/);
  assert.match(adapters, /profileObjectId !== identity\.objectId/);
  assert.match(adapters, /normalizeMicrosoftAccountEmail\(/);
  assert.doesNotMatch(adapters, /!email\.includes\("@"\)/);
  assert.match(adapters, /providerId: identity\.objectId/);
  assert.match(accountLinking, /account\.oauthProvider === null/);
});

test("Microsoft identity anchors and email fallback fail closed structurally", () => {
  assert.match(accountLinking, /account\.oauthProviderId === null/);
  assert.match(adapters, /!email/);
  assert.match(adapters, /profileObjectId !== identity\.objectId/);
});



