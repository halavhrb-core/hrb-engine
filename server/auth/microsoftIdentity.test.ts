import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeMicrosoftTenantId,
  validateMicrosoftIdentityClaims,
} from "./microsoftIdentity.ts";

const tenantId = "11111111-2222-3333-4444-555555555555";
const clientId = "hrb-client";
const nonce = "browser-transaction-nonce";
const claims = {
  tid: tenantId,
  iss: `https://login.microsoftonline.com/${tenantId}/v2.0`,
  aud: clientId,
  nonce,
  sub: "pairwise-subject",
  oid: "directory-object-id",
};

test("requires a concrete Entra tenant UUID", () => {
  assert.equal(normalizeMicrosoftTenantId("common"), null);
  assert.equal(normalizeMicrosoftTenantId("organizations"), null);
  assert.equal(normalizeMicrosoftTenantId(` ${tenantId.toUpperCase()} `), tenantId);
});

test("accepts claims bound to tenant, issuer, audience, nonce and object id", () => {
  assert.deepEqual(
    validateMicrosoftIdentityClaims(claims, tenantId, clientId, nonce),
    { tenantId, subject: "pairwise-subject", objectId: "directory-object-id" },
  );
});

for (const [name, replacement] of [
  ["tenant", { tid: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee" }],
  ["issuer", { iss: "https://login.microsoftonline.com/common/v2.0" }],
  ["audience", { aud: "other-client" }],
  ["nonce", { nonce: "other-browser" }],
  ["subject", { sub: "" }],
  ["object id", { oid: "" }],
] as const) {
  test(`rejects a mismatched ${name}`, () => {
    assert.equal(
      validateMicrosoftIdentityClaims({ ...claims, ...replacement }, tenantId, clientId, nonce),
      null,
    );
  });
}
