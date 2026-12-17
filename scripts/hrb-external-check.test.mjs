import test from 'node:test';
import assert from 'node:assert/strict';
import { checkSites, report } from './hrb-external-check.mjs';

const hub = 'https://hrb-desktop-hub.halavhrb-5405.chatgpt.site';
const title = '<title>HRB | لوحة الوصول</title><section id="center"></section>';
const html = body => new Response(body, { headers: { 'content-type': 'text/html; charset=UTF-8' } });
function expected(url) {
  if (url === hub + '/') return html(title);
  if (url === hub + '/api/session') return Response.json({ signed: false, active: false });
  return new Response(null, { status: 401 });
}

test('only fixed HTTPS GETs run, once, without identity or redirects', async () => {
  const calls = [];
  const rows = await checkSites((url, options) => {
    calls.push([url, options]);
    return expected(url);
  });
  assert.equal(report(rows, () => {}), 0);
  assert.equal(rows.length, 41);
  assert.equal(new Set(calls.map(([url]) => url)).size, rows.length);
  assert.deepEqual([...new Set(rows.map(row => row.id))],
    ['hub', 'ledger', 'field', 'home', 'farms', 'office', 'finance']);
  for (const [url, options] of calls) {
    assert.match(url, /^https:\/\/hrb-(?:desktop-hub|(?:ledger|field|home|farms|office)-check|financial-command)\.halavhrb-5405\.chatgpt\.site\//);
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.headers, undefined);
    assert.equal(options.cache, 'no-store');
    assert.ok(options.signal instanceof AbortSignal);
  }
  for (const [id, path] of [['ledger', '/api/tools'], ['field', '/HRB-field-cameras.json'],
    ['home', '/HRB-home-audio.json'], ['farms', '/api/orders'],
    ['office', '/api/attachments?reference=HRB-CI-SYNTHETIC'], ['finance', '/api/command/check']]) {
    assert.ok(rows.some(row => row.id === id && row.path === path && row.status === 401));
  }
});

test('redirects, permission errors, missing routes, service failures and accidental access all fail', async () => {
  for (const status of [200, 302, 403, 404, 429, 500]) {
    let cancelled = false;
    const rows = await checkSites(url => url.endsWith('/api/tools')
      ? { status, body: { async cancel() { cancelled = true; } } } : expected(url));
    assert.equal(cancelled, true);
    assert.equal(rows.filter(row => !row.ok).length, 1);
    assert.equal(rows.find(row => !row.ok).reason, 'http');
    assert.equal(report(rows, () => {}), 1);
  }
});

test('HTTP 200 requires the hub page and exact anonymous JSON, with bounded reads', async () => {
  for (const replacement of [
    () => Response.json({ active: false, signed: true }),
    () => Response.json({ active: true, signed: false }),
    () => Response.json({ active: false, signed: false, private: 'hidden' }),
    () => Response.json({ signed: false }),
    () => html('{"active":false,"signed":false}'),
    () => new Response('{', { headers: { 'content-type': 'application/json' } }),
    () => new Response(' '.repeat(4097) + '{"active":false,"signed":false}', {
      headers: { 'content-type': 'application/json' },
    }),
  ]) {
    const rows = await checkSites(url => url.endsWith('/api/session') ? replacement() : expected(url));
    assert.deepEqual(rows.filter(row => !row.ok).map(row => row.path), ['/api/session']);
  }
  const rows = await checkSites(url => url === hub + '/' ? html('Please sign in') : expected(url));
  assert.equal(rows[0].ok, false);
});

test('network errors and private responses never leak details or skip other sites', async () => {
  const marker = 'PRIVATE_SYNTHETIC_SENTINEL';
  const rows = await checkSites(url => {
    if (url.endsWith('/api/orders')) throw new Error(marker);
    if (url.endsWith('/api/command/check')) return new Response(marker);
    return expected(url);
  });
  const logs = [];
  assert.equal(rows.length, 41);
  assert.equal(rows.filter(row => !row.ok).length, 2);
  assert.equal(report(rows, line => logs.push(line)), 1);
  assert.ok(!JSON.stringify({ logs, rows }).includes(marker));
  assert.equal(report([], () => {}), 1);
});
