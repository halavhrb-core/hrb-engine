#!/usr/bin/env node
// Public boundary only. No accounts, browser state, tokens or dynamic destinations.
import { pathToFileURL } from 'node:url';

const files = [
  ['ledger', 'grocery-ledger', '/checks.html', '/api/tools'],
  ['field', 'field-cameras'],
  ['home', 'home-audio'],
  ['farms', 'farm-readings', '/checks.html', '/orders.html', '/api/orders'],
  ['office', 'office-requests', '/checks.html', '/api/attachments?reference=HRB-CI-SYNTHETIC'],
];
const sites = [
  ['hub', 'hrb-desktop-hub', ['/', '/api/session']],
  ...files.map(([id, tag, ...extra]) => [id, 'hrb-' + id + '-check', [
    '/', '/api/space', '/api/space?space=hrb', '/api/file', '/api/file?space=hrb',
    '/HRB-' + tag + '.json', ...extra,
  ]]),
  ['finance', 'hrb-financial-command', ['/', '/api/command/check']],
];

async function boundedText(response, limit) {
  const reader = response.body?.getReader();
  if (!reader) throw Error('missing body');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let result = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return result + decoder.decode();
      size += value.byteLength;
      if (size > limit) throw Error('large response');
      result += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

async function publicContract(response, path) {
  const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (path === '/') {
    if (type !== 'text/html') return false;
    const page = await boundedText(response, 1024 * 1024);
    return page.includes('<title>HRB | لوحة الوصول</title>') && page.includes('id="center"');
  }
  if (type !== 'application/json') return false;
  const session = JSON.parse(await boundedText(response, 4096));
  return session?.active === false && session.signed === false && Object.keys(session).length === 2;
}

async function verify(fetcher, id, slug, path) {
  const expected = id === 'hub' ? 200 : 401;
  const signal = AbortSignal.timeout(12_000);
  const row = { id, path, expected, status: null, ok: false };
  let response;
  try {
    response = await fetcher('https://' + slug + '.halavhrb-5405.chatgpt.site' + path, {
      method: 'GET', redirect: 'manual', credentials: 'omit', cache: 'no-store', signal,
    });
    row.status = response.status;
    if (response.redirected || response.status !== expected) return { ...row, reason: 'http' };
    if (id === 'hub' && !await publicContract(response, path)) return { ...row, reason: 'contract' };
    return { ...row, ok: true, reason: id === 'hub' ? 'public' : 'login-required' };
  } catch {
    const reason = signal.aborted ? 'timeout' : response ? 'invalid-response' : 'network';
    return { ...row, reason };
  } finally {
    // Do not read protected content even if a private URL unexpectedly returns 200.
    await response?.body?.cancel().catch(() => {});
  }
}

export async function checkSites(fetcher = fetch) {
  // One in-flight GET per site. Never retry or follow a login redirect.
  const groups = await Promise.all(sites.map(async ([id, slug, paths]) => {
    const rows = [];
    for (const path of paths) rows.push(await verify(fetcher, id, slug, path));
    return rows;
  }));
  return groups.flat();
}

export function report(rows, write = console.log) {
  for (const row of rows) {
    write([row.ok ? 'PASS' : 'FAIL', row.id, row.path, row.status ?? '-', row.reason].join(' '));
  }
  const passed = rows.filter(row => row.ok).length;
  write('Anonymous access checks ' + passed + '/' + rows.length);
  return passed === rows.length && passed > 0 ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = report(await checkSites());
}
