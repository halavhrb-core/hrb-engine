import assert from "node:assert/strict";
import test from "node:test";
import { resolveTenantAuthorizationRole } from "../server/auth/tenantAdminRole.ts";

test("global admin with ordinary membership keeps ordinary tenant authority", () => {
  assert.equal(resolveTenantAuthorizationRole("admin", "member"), "member");
  assert.equal(resolveTenantAuthorizationRole("admin", "viewer"), "viewer");
});

test("global admin with explicit elevated membership retains tenant admin", () => {
  assert.equal(
    resolveTenantAuthorizationRole("admin", "tenant_admin"),
    "admin",
  );
  assert.equal(resolveTenantAuthorizationRole("admin", " OWNER "), "admin");
});

test("ordinary users retain their canonical membership permission role", () => {
  assert.equal(
    resolveTenantAuthorizationRole("user", "warehouse_manager"),
    "warehouse_manager",
  );
});

test("missing and malformed membership roles fail closed", () => {
  for (const role of [null, undefined, "", "member/owner", 1]) {
    assert.equal(resolveTenantAuthorizationRole("admin", role), null);
  }
});
