import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isPatched2x } from './check-security-version.mjs';
test('rejects observed runtime and vulnerable boundary versions', () => {
  for (const v of ['2.29.10','2.41.3','2.42.0','2.40.99']) assert.equal(isPatched2x(v), false, v);
});
test('accepts both patched release lines and chosen stable pin', () => {
  for (const v of ['2.41.4','2.41.7','2.42.1','2.42.3','2.42.4','2.43.0']) assert.equal(isPatched2x(v), true, v);
});
test('fails closed for unknown majors, tags, malformed input and prereleases', () => {
  for (const v of ['','latest','stable','1.123.83','3.0.0','2.42.4-rc.1','2.42','2.42.4\n']) assert.equal(isPatched2x(v), false, v);
});
test('override only pins observed service image', () => {
  const text = readFileSync(new URL('../compose/security-20261007.yml', import.meta.url), 'utf8');
  const lines = text.split('\n').filter(l => l.trim() && !l.startsWith('#'));
  assert.deepEqual(lines, ['services:', '  n8n:', '    image: docker.n8n.io/n8nio/n8n:2.42.4']);
});
