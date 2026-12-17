import assert from "node:assert/strict";
import test from "node:test";

import { stripUnverifiedTenantAuthorization } from "./tenantAuthorizationSanitizer.ts";

test("strips legacy tenant authority without mutating the authenticated identity", () => {
  const identity = {
    id: 17,
    openId: "oid-17",
    name: "Tenant member",
    tenantId: "tenant-revoked",
    tenantRole: "admin",
  };

  const result = stripUnverifiedTenantAuthorization(identity);

  assert.deepEqual(result, {
    id: 17,
    openId: "oid-17",
    name: "Tenant member",
  });
  assert.equal(identity.tenantId, "tenant-revoked");
  assert.equal(identity.tenantRole, "admin");
});

test("never preserves null or undefined tenant authorization placeholders", () => {
  for (const identity of [
    { id: 1, tenantId: null, tenantRole: null },
    { id: 2, tenantId: undefined, tenantRole: undefined },
  ]) {
    const result = stripUnverifiedTenantAuthorization(identity);
    assert.equal(Object.hasOwn(result, "tenantId"), false);
    assert.equal(Object.hasOwn(result, "tenantRole"), false);
  }
});
