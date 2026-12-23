import assert from 'node:assert/strict'
import { once } from 'node:events'
import { request } from 'node:http'
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createServer } from './server.mjs'

const sha = 'a'.repeat(40)
const titles = {
  office: 'دِيوان الأعمال | HRB Office', ledger: 'مِيزان | HRB Ledger',
  house: 'مَلاذ | HRB Smart House', sawti: 'صَوتي ستوديو | HRB Sawti',
  farm: 'حَصاد | HRB Farms'
}

const index = platform => '<div id="hrb-gate"></div><template id="hrb-product"></template><meta name="hrb-app-scope" content="' + platform + '"><title>' + titles[platform] + '</title>'
function build(t, platform) {
  const dir = mkdtempSync(join(tmpdir(), 'hrb-static-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writeFileSync(join(dir, 'index.html'), index(platform))
  for (const name of ['styles.css', 'app.js', 'office-services.mjs', 'isolate-wav.py', 'secret.txt']) {
    writeFileSync(join(dir, name), name)
  }
  writeFileSync(join(dir, 'app.js'), '// HRB_APP_SCOPE:' + platform +
    '\n["https://hrb.it.com/api/trpc/scopeSession.current","https://hrb.it.com/login?app=' + platform + '"]')
  return { dir, platform, sha, appScope: platform }
}

for (const platform of Object.keys(titles)) test(platform + ' serves only its own selected assets', async t => {
  const server = createServer(build(t, platform)).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const port = server.address().port
  const get = (path, headers = {}, method = 'GET') => new Promise((resolve, reject) => {
    request({ hostname: '127.0.0.1', port, method, path, headers: { host: platform + '.hrb.it.com', ...headers } }, res => {
      let body = ''
      res.setEncoding('utf8').on('data', chunk => { body += chunk })
      res.on('end', () => resolve({ status: res.statusCode, body, headers: res.headers }))
    }).on('error', reject).end()
  })
  assert.deepEqual(JSON.parse((await get('/healthz')).body), { ok: true, platform, sha, scope: 'frontend' })
  const home = await get('/')
  assert.equal(home.status, 200)
  assert.equal(home.body, index(platform))
  assert.equal(home.headers['x-hrb-app-scope'], platform)
  assert.equal(home.headers['content-security-policy'].includes('/api/trpc/scopeIntegrations.summary'), platform !== 'office')
  for (const host of ['other.example', 'hrb.it.com', 'fake.run.app', ...Object.keys(titles).filter(p => p !== platform).map(p => p + '.hrb.it.com')]) {
    assert.equal((await get('/?scope=' + platform, {host})).status, 421)
  }
  assert.ok(home.headers['content-security-policy'].includes('/api/trpc/scopeSession.current'))
  const login = await get('/login')
  assert.equal(login.status, 302)
  assert.equal(login.headers.location, 'https://hrb.it.com/login?app=' + platform)
  assert.equal((await get('/login?app=business')).status, 404)
  assert.equal((await get('/login', {host:'bad.example'})).status, 421)
  const head = await get('/index.html', {}, 'HEAD')
  assert.equal(head.body, '')
  assert.equal(+head.headers['content-length'], Buffer.byteLength(home.body))
  assert.match((await get('/styles.css')).headers['content-type'], /text\/css/)
  assert.match((await get('/app.js?v=1')).headers['content-type'], /javascript/)
  assert.equal((await get('/office-services.mjs')).status, platform === 'office' ? 200 : 404)
  assert.equal((await get('/isolate-wav.py')).status, platform === 'sawti' ? 200 : 404)
  for (const path of ['/secret.txt', '/../index.html', '/%2e%2e/app.js', '//app.js', '/api/file', '/mcp']) {
    assert.equal((await get(path)).status, 404)
  }
  assert.equal((await get('/', { host: 'hrb.it.com' })).status, 421)
  assert.equal((await get('/', { 'OAI-Authenticated-User-Id': 'bad' })).status, 400)
  assert.equal((await get('/', {}, 'POST')).status, 405)
})

test('refuses mismatched platform, invalid build metadata and linked assets', t => {
  const config = build(t, 'office')
  assert.throws(() => createServer({ ...config, platform: 'business' }), /HRB_PLATFORM/)
  assert.throws(() => createServer({ ...config, platform: 'house' }), /title/)
  assert.throws(() => createServer({ ...config, sha: 'latest' }), /HRB_SOURCE_SHA/)
  const script = join(config.dir, 'app.js')
  for (const appScope of ['business', '', 'ledger', 'all']) {
    assert.throws(() => createServer({ ...config, appScope }), /VITE_HRB_APP_SCOPE/)
  }
  writeFileSync(script, '// HRB_APP_SCOPE:farm\n')
  assert.throws(() => createServer(config), /VITE_HRB_APP_SCOPE/)
  writeFileSync(script, '// HRB_APP_SCOPE:office\n')
  assert.throws(() => createServer(config), /single sign-on/)
  rmSync(script)
  assert.throws(() => createServer(config), /Invalid asset/)
  symlinkSync('secret.txt', script)
  assert.throws(() => createServer(config), /Invalid asset/)
})
