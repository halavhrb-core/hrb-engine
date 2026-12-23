import assert from 'node:assert/strict'
import { checkSessionContract } from './session-contract.mjs'
const [platform, origin, sha] = process.argv.slice(2)
assert.match(sha, /^[0-9a-f]{40}$/)
const signal = AbortSignal.timeout(5000)
async function read(path, html = false) {
  const r = await fetch(new URL(path, origin), { redirect: 'error', signal, cache: 'no-store' })
  assert.equal(r.status, 200)
  if (platform !== 'business') assert.equal(r.headers.get('x-hrb-app-scope'), platform)
  if (html) {
    const page = await r.text()
    assert.deepEqual([...page.matchAll(/<meta\s+name="hrb-app-scope"\s+content="([^"]+)"\s*\/?>/g)].map(m => m[1]), [platform])
    return page
  }
  return r.json()
}
if (platform === 'business') {
  const [ready, health, version, page] = await Promise.all([
    read('/ready'), read('/api/health'), read('/api/version'), read('/', true),
    // Tagged run.app candidates are never trusted as public cookie origins.
    ...(origin === 'https://hrb.it.com'
      ? ['farm','ledger','office','house','sawti'].map(scope => checkSessionContract(scope, signal))
      : [])
  ])
  assert(health.ok && health.service === 'hrb-engine' && ready.ready)
  assert(ready.dependencies.some(d => d.name === 'database' && d.state === 'ok'))
  assert(ready.dependencies.some(d => d.name === 'release_identity' && d.state === 'ok'))
  for (const r of [version, ready.release]) {
    assert.equal(r.branch, 'hrb-phase3-orchestration')
    assert.equal(r.commit, sha)
    assert.equal(r.canonicalHead, sha)
    assert.equal(r.canonicalAligned, true)
  }
  assert.match(page, /HRB Business/)
} else {
  assert(['office','ledger','house','sawti','farm'].includes(platform))
  const [health, home] = await Promise.all([read('/healthz'), read('/', true), checkSessionContract(platform, signal)])
  assert.deepEqual(health, { ok: true, platform, sha, scope: 'frontend' })
  assert.ok(home.includes('<template id="hrb-product">') && home.includes('id="hrb-gate"'))
  const login = await fetch(new URL('/login', origin), { redirect: 'manual', signal, cache: 'no-store' })
  assert.equal(login.status, 302)
  assert.equal(login.headers.get('location'), 'https://hrb.it.com/login?app=' + platform)
  assert.match(home, /<title>[^<]+<\/title>/i)
}
console.log('Verified', origin, sha)
