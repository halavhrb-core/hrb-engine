import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const api = read('server/routers/documents.ts');
const archive = read('client/src/pages/documents/Archive.tsx');

test('archive SQL binds tenant, link, literal search and pagination separately', async () => {
  assert.match(api, /admittedEnterpriseProcedure\("documents", "documents"\)/);
  assert.match(api, /min\(0\).max\(1000000\).default\(0\)/);
  assert.match(api, /min\(1\).max\(200\).default\(100\)/);
  const handler = api.slice(api.indexOf('.query(') + 7, api.lastIndexOf('}),') + 1);
  const run = runInNewContext('(' + handler + ')', {
    resolveTenantId: user => user.scope, rows: s => s,
    sql: (parts, ...args) => ({ text: parts.join('?'), args }),
  });
  for (const linkedTo of ['customer', 'transaction']) {
    const result = await run({
      ctx: { user: { scope: 'scope-A' } },
      input: { linkedTo, entityId: '91', docType: 'receipt', search: 'ref%_42', limit: 26, offset: 50 },
    });
    assert.match(result.text, /WHERE tenant_id=\?/);
    assert.match(result.text, /ORDER BY created_at DESC, id DESC\s+LIMIT \? OFFSET \?/);
    assert.match(result.text, /strpos\(lower\(concat_ws\(' ', id, title, doc_type, entity_type, entity_id/);
    assert.match(archive, /رقم المستند .*String\(row\.id\)/);
    assert.doesNotMatch(result.text, /scope-A|ref%_42|SELECT \*/);
    assert.equal(result.args[0], 'scope-A');
    assert.deepEqual(result.args.slice(-2), [26, 50]);
    for (const v of ['91', linkedTo, 'receipt', 'ref%_42']) assert.ok(result.args.includes(v));
  }
});

test('archive is read-only, provides page lookahead and exposes no raw key or digest', () => {
  assert.match(archive, /trpc.documents.list.useQuery/);
  assert.match(archive, /limit: pageSize \+ 1/);
  assert.match(archive, /rows.slice\(0, pageSize\)/);
  assert.match(archive, /setOffset\(0\)/);
  assert.match(archive, /row.has_storage/);
  assert.match(archive, /row.has_verified_hash/);
  assert.doesNotMatch(archive, /storage_key|sha256_hash|file_hash|useMutation|In Development/);
  assert.doesNotMatch(api, /^\s*(storage_key|sha256_hash|file_hash)\s*[,\n]/m);
});
