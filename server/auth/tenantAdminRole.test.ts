import assert from "node:assert/strict";
import test from "node:test";
import { isTenantAdminRole } from "./tenantAdminRole.ts";

test("accepts explicit elevated roles from the active tenant membership", () => {
  for (const role of ["admin", "tenant_admin", "owner", "business_owner", " OWNER "]) {
    assert.equal(isTenantAdminRole(role), true, role);
  }
});

test("rejects ordinary, absent and malformed tenant membership roles", () => {
  for (const role of ["member", "viewer", "", "platform_owner", null, undefined, 1]) {
    assert.equal(isTenantAdminRole(role), false, String(role));
  }
});
