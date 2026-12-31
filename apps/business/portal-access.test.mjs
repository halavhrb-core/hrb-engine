import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const source = readFileSync(new URL('../../client/src/pages/admin/Users.tsx', import.meta.url), 'utf8');
const start = source.indexOf('type PortalLink');
const boundary = source.indexOf('function PortalLinks(');
const end = source.indexOf('  const visible = links?');
const handlers = source.slice(start, boundary) + source.slice(source.indexOf('  async function checkSession()', boundary), end);
const js = ts.transpile(handlers, { target: ts.ScriptTarget.ES2022 });
const active = { id: 4, userId: 15, customerId: 28, customerName: 'العميل التجريبي', accessState: 'ACTIVE', updatedAt: 125, grantedAt: 123, revokedAt: null };
const suspended = { ...active, accessState: 'SUSPENDED', revokedAt: 456 };

function exercise(link, { fresh = [link], confirm = true, tenantId = 'sample' } = {}) {
  const calls = [];
  const messages = [];
  const context = {
    client: {
      auth: { me: { query: async () => ({ id: 2, tenantId, role: 'admin' }) } },
      externalCustomerAccess: {
        list: { query: async () => fresh },
        setState: { mutate: async ({ id, state, expectedUpdatedAt }) => {
          assert.equal(expectedUpdatedAt,125);
          calls.push([id, state]);
          fresh = fresh.map(row => row.id === id ? { ...row, accessState: state } : row);
        } },
      },
    },
    links: [link], tenantId: 'sample', actorId: 2, name: 'مؤسسة اختبار', owner: false,
    window: { confirm: text => { messages.push(text); return confirm; } },
    setBusy() {}, busy: false, setNotice() {}, setMembers() {}, setMemberError() {}, setLinks() {},
  };
  const refresh = runInNewContext(js + '\nrefresh', context);
  return refresh(link).then(() => ({ calls, messages }));
}

test('existing portal links require confirmation naming tenant, customer and account', async () => {
  const result = await exercise(active, { confirm: false });
  assert.deepEqual(result.calls, []);
  assert.match(result.messages[0], /sample.*28.*15/s);
  assert.deepEqual((await exercise(active)).calls, [[4, 'SUSPENDED']]);
  assert.deepEqual((await exercise(suspended)).calls, [[4, 'ACTIVE']]);
});
test('no state mutation after a tenant switch, revocation, competing access, or stale metadata', async () => {
  for (const options of [
    { tenantId: 'other' },
    { fresh: [{ ...suspended, accessState: 'REVOKED' }] },
    { fresh: [suspended, { ...active, id: 12, customerId: 90 }] },
    { fresh: [{ ...suspended, revokedAt: 999 }] },
    { fresh: [{ ...suspended, updatedAt: 129 }] },
    { fresh: [] },
  ]) assert.deepEqual((await exercise(suspended, options)).calls, []);
  assert.deepEqual((await exercise({ ...active, userId: 2 })).calls, []);
  assert.deepEqual((await exercise({ ...active, accessState: 'REVOKED' })).calls, []);
});
test('scope and visibility stay separate from platform and staff administration', () => {
  assert.match(source, /access.shell === "TENANT_ADMIN"/);
  assert.match(source, /user.tenantId === tenant.id/);
  assert.match(source, /if \(owner\) \{[\s\S]*listTenantMembers.query/);
  assert.doesNotMatch(source, /\.grant\.|grantScope|revokeScope|user_open_id|localStorage/);
});
