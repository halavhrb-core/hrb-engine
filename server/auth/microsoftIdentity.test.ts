import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeMicrosoftAccountEmail,
  normalizeMicrosoftClientId,
  normalizeMicrosoftObjectId,
  normalizeMicrosoftRedirectUri,
  normalizeMicrosoftTenantId,
  validateMicrosoftIdentityClaims,
} from "./microsoftIdentity.ts";

const tenantId = "11111111-2222-3333-4444-555555555555";
const clientId = "99999999-8888-4777-8666-555555555555";
const nonce = "browser-transaction-nonce";
const claims = {
  tid: tenantId,
  iss: `https://login.microsoftonline.com/${tenantId}/v2.0`,
  aud: clientId,
  nonce,
  sub: "pairwise-subject",
  oid: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
};

test("requires a concrete Entra tenant UUID", () => {
  assert.equal(normalizeMicrosoftTenantId("common"), null);
  assert.equal(normalizeMicrosoftTenantId("organizations"), null);
  assert.equal(normalizeMicrosoftTenantId(` ${tenantId.toUpperCase()} `), tenantId);
});

test("requires a canonical Entra application UUID and exact HTTPS callback origin", () => {
  assert.equal(normalizeMicrosoftClientId("not-an-entra-app-id"), null);
  assert.equal(
    normalizeMicrosoftClientId(` ${clientId.toUpperCase()} `),
    clientId,
  );
  assert.equal(
    normalizeMicrosoftRedirectUri("https://hrb.it.com/"),
    "https://hrb.it.com/api/auth/callback/microsoft",
  );
  assert.equal(normalizeMicrosoftRedirectUri("http://hrb.it.com/"), null);
  assert.equal(normalizeMicrosoftRedirectUri("https://hrb.it.com/path"), null);
  assert.equal(normalizeMicrosoftRedirectUri("https://hrb.it.com/?next=evil"), null);
  assert.equal(normalizeMicrosoftRedirectUri("https://user@hrb.it.com/"), null);
  assert.equal(normalizeMicrosoftRedirectUri(""), null);
});

test("accepts claims bound to tenant, issuer, audience, nonce and object id", () => {
  assert.deepEqual(
    validateMicrosoftIdentityClaims(claims, tenantId, clientId, nonce),
    { tenantId, subject: "pairwise-subject", objectId: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee" },
  );
});

test("rejects an audience that is not an Entra application UUID", () => {
  assert.equal(
    validateMicrosoftIdentityClaims(
      { ...claims, aud: "not-an-entra-app-id" },
      tenantId,
      "not-an-entra-app-id",
      nonce,
    ),
    null,
  );
});

for (const [name, replacement] of [
  ["tenant", { tid: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee" }],
  ["issuer", { iss: "https://login.microsoftonline.com/common/v2.0" }],
  ["audience", { aud: "other-client" }],
  ["nonce", { nonce: "other-browser" }],
  ["subject", { sub: "" }],
  ["object id", { oid: "" }],
  ["malformed object id", { oid: "not-a-directory-object-guid" }],
] as const) {
  test(`rejects a mismatched ${name}`, () => {
    assert.equal(
      validateMicrosoftIdentityClaims({ ...claims, ...replacement }, tenantId, clientId, nonce),
      null,
    );
  });
}

test("requires and canonicalizes a directory object UUID", () => {
  assert.equal(normalizeMicrosoftObjectId("not-a-guid"), null);
  assert.equal(
    normalizeMicrosoftObjectId(" AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE "),
    "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
  );
});

test("accepts a strict account email and rejects guest routing aliases", () => {
  assert.equal(
    normalizeMicrosoftAccountEmail(" Owner@HRB.IT.COM ", "ignored@tenant.onmicrosoft.com"),
    "owner@hrb.it.com",
  );
  assert.equal(
    normalizeMicrosoftAccountEmail(null, "owner_hrb.it.com#EXT#@tenant.onmicrosoft.com"),
    null,
  );
  assert.equal(normalizeMicrosoftAccountEmail(null, "missing-domain@"), null);
});


