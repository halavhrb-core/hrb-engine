import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { apps, originOf, selectScope, summaryPath, sessionPath, logoutPath } from '../../shared/app-scopes.mjs'
import { appScopeBoundary, assertEngineScope } from '../../server/_core/appScope.ts'

const scopes = ['business','farm','house','ledger','office','sawti']
const local = path => fileURLToPath(new URL('../../' + path, import.meta.url))

test('all 30 foreign scope builds fail before copying or bundling', () => {
  assert.deepEqual(Object.keys(apps).sort(), scopes)
  for (const scope of scopes) {
    assert.equal(selectScope(scope, {}), scope)
    for (const foreign of scopes.filter(k => k !== scope)) {
      const env = { ...process.env, VITE_HRB_APP_SCOPE: foreign }
      const attempt = spawnSync(process.execPath, [local('scripts/run-scoped-build.mjs'), scope], { env, encoding: 'utf8' })
      assert.notEqual(attempt.status, 0)
      assert.ok(attempt.stderr.includes('Expected VITE_HRB_APP_SCOPE=' + scope))
    }
    const env = { ...process.env }
    delete env.VITE_HRB_APP_SCOPE
    const direct = spawnSync(process.execPath, [local('apps/' + apps[scope] + '/build.mjs')], { env, encoding: 'utf8' })
    assert.notEqual(direct.status, 0)
    assert.ok(direct.stderr.includes('Expected VITE_HRB_APP_SCOPE=' + scope))
  }
  for (const invalid of ['all', 'constructor', 'smart-house', '../farm', 'FARM', '']) {
    assert.throws(() => selectScope(invalid, {}))
  }
})

function invoke(origin, path = summaryPath, headers = {}, method = 'GET') {
  const req = { originalUrl: path, method, headers: { host: 'hrb.it.com', origin, ...headers } }
  const result = { headers: {}, status: 0, next: 0 }
  const res = {
    vary(k) { result.headers.Vary = k },
    setHeader(k,v) { result.headers[k] = v },
    status(s) { result.status = s; return this },
    end() {}
  }
  appScopeBoundary(req, res, () => { result.next++ })
  return result
}

test('specialist browser requests cannot select a foreign route, session or tenant', () => {
  for (const scope of scopes.slice(1)) {
    const origin = originOf(scope)
    const valid = invoke(origin)
    assert.equal(valid.next, 1)
    assert.equal(valid.headers['Access-Control-Allow-Origin'], origin)
    assert.equal(valid.headers['Access-Control-Allow-Credentials'], 'true')
    assert.equal(valid.headers.Vary, 'Origin')
    assert.equal(valid.headers['Cache-Control'], 'private, no-store')
    assert.equal(invoke(undefined, '/', { host: new URL(origin).host }).status, 421)
    for (const blocked of [
      ...['POST','OPTIONS','PUT','HEAD','DELETE'].map(m => invoke(origin, summaryPath, {}, m)),
      ...['/','/api/trpc/accounting.list','/api/auth','/retail/pos',summaryPath + '?input=1',
        summaryPath + ',inventory.list',summaryPath + '/',summaryPath + '?batch=1'].map(p => invoke(origin, p)),
      ...['authorization','x-hrb-tenant','x-hrb-app-scope','oai-user','content-length','transfer-encoding'].map(k => invoke(origin, summaryPath, {[k]:'4'})),
      invoke(origin, summaryPath, { host: 'other.example', 'x-forwarded-host': 'hrb.it.com' }),
    ]) {
      assert.equal(blocked.next, 0)
      assert.equal(blocked.status, 403)
      assert.equal(blocked.headers['Access-Control-Allow-Origin'], undefined)
    }
  }
  for (const origin of [undefined, 'null', 'https://farm.hrb.it.com.evil.invalid', 'http://farm.hrb.it.com', 'https://hrb.it.com']) {
    assert.equal(invoke(origin).status, 403)
  }
  for (const path of ['/api/version','/api/trpc/auth.me','/retail/pos','/ready']) {
    for (const origin of [undefined, 'https://hrb.it.com']) {
      assert.deepEqual(invoke(origin, path), { headers: {}, status: 0, next: 1 })
    }
  }
})

test('the engine refuses mismatched runtime scope and retired SPA URLs', () => {
  for (const value of [undefined, '', ...scopes.slice(1)]) {
    assert.throws(() => assertEngineScope({ VITE_HRB_APP_SCOPE: value }))
  }
  assert.throws(() => assertEngineScope({ VITE_HRB_APP_SCOPE: 'business', HRB_APP_SCOPE: 'farm' }))
  assertEngineScope({ VITE_HRB_APP_SCOPE: 'business', HRB_APP_SCOPE: 'business' })
  for (const path of ['/sectors/agriculture', '/locations/farms', '/agri?scope=business', '/farm', '/office',
    '/smart-house', '/ledger', '/sawti/', '/apps/farm/report']) {
    assert.equal(invoke(undefined, path).status, 404)
  }
  for (const path of ['/accounting/general-ledger','/locations/warehouses','/api/trpc/officeService.list']) {
    assert.equal(invoke(undefined, path).next, 1)
  }
})

for (const scope of scopes.slice(1)) {
  test(scope + ' may check its own session and end it without a tenant selector', () => {
    const origin = originOf(scope)
    const grant = invoke(origin, sessionPath)
    assert.equal(grant.next, 1)
    assert.equal(grant.headers['Access-Control-Allow-Origin'], origin)
    assert.equal(grant.headers['Cache-Control'], 'private, no-store')
    assert.equal(grant.headers['Access-Control-Allow-Credentials'], 'true')
    const preflight = {
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'x-hrb-logout'
    }
    assert.equal(invoke(origin, logoutPath, preflight, 'OPTIONS').status, 204)
    assert.equal(invoke(origin, logoutPath, {'x-hrb-logout':'1'}, 'POST').next, 1)
    for (const request of [
      invoke(origin, sessionPath + '?input=1'), invoke(origin, sessionPath + ',auth.me'),
      invoke(origin, sessionPath, {authorization:'Bearer bad'}),
      invoke(origin, sessionPath, {'x-hrb-tenant':'other'}),
      invoke(origin, sessionPath, {}, 'POST'), invoke(origin, logoutPath),
      invoke(origin, logoutPath, {}, 'POST'),
      invoke(origin, logoutPath, {'x-hrb-logout':'1','content-length':'1'}, 'POST'),
      invoke(origin, logoutPath, {...preflight,'access-control-request-headers':'x-hrb-logout,x-hrb-role'}, 'OPTIONS'),
      invoke('https://unrelated.example', logoutPath, {'x-hrb-logout':'1'}, 'POST'),
      invoke('https://unrelated.example', sessionPath), invoke(undefined, sessionPath)
    ]) {
      assert.equal(request.next, 0)
      assert.equal(request.status, 403)
      assert.equal(request.headers['Access-Control-Allow-Origin'], undefined)
    }
    assert.equal(invoke(originOf('business'), logoutPath, {}, 'POST').next, 1)
  })
}
