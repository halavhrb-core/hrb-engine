import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(
  new URL("../server/routers/siteOperations.ts", import.meta.url),
  "utf8",
);

test("front gate requires both global and elevated tenant roles", () => {
  const writable = source.match(
    /function writable[\s\S]*?\n}\nasync function assertCurrentTenantAdmin/,
  )?.[0] ?? "";
  assert.match(writable, /user\.role !== "admin"/);
  assert.match(writable, /!isTenantAdminRole\(user\.tenantRole\)/);
});

test("transaction gate locks current user and active elevated membership", () => {
  const gate = source.match(
    /async function assertCurrentTenantAdmin[\s\S]*?\n}\nfunction translate/,
  )?.[0] ?? "";
  assert.match(gate, /FROM users AS actor/);
  assert.match(gate, /JOIN tenant_memberships AS membership/);
  assert.match(gate, /membership\.status = 'active'/);
  assert.match(gate, /actor\.role = 'admin'/);
  assert.match(gate, /actor\.status = 'active'/);
  assert.match(gate, /FOR SHARE OF actor, membership/);
  for (const role of ["admin", "tenant_admin", "owner", "business_owner"])
    assert.match(gate, new RegExp(`'${role}'`));
});

test("every site/device write revalidates authority inside its transaction", () => {
  const calls = source.match(
    /await assertCurrentTenantAdmin\(tx, ctx\.tenantId, ctx\.user\.id\);/g,
  );
  assert.equal(calls?.length, 3);
  for (const mutation of ["saveSite", "registerDevice", "archiveDevice"]) {
    const start = source.indexOf(`${mutation}:`);
    assert.notEqual(start, -1);
    const next = source.indexOf("}),", start);
    assert.match(source.slice(start, next), /db\.transaction\(async tx =>/);
    assert.match(
      source.slice(start, next),
      /await assertCurrentTenantAdmin\(tx, ctx\.tenantId, ctx\.user\.id\);/,
    );
  }
});
