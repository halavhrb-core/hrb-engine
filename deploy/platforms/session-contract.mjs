import assert from 'node:assert/strict'
import { apps, originOf, sessionPath, summaryPath, logoutPath } from '../../shared/app-scopes.mjs'

// Non-mutating release probe. Do not switch traffic to a login-gated frontend
// until the engine recognizes both the route and that exact browser origin.
export async function checkSessionContract(scope, signal, send = fetch) {
  assert(Object.hasOwn(apps, scope) && scope !== 'business')
  const origin = originOf(scope)
  const engine = originOf('business')
  async function read(path, method = 'GET', headers = {}) {
    const response = await send(engine + path, {
      method, headers: { Origin: origin, ...headers }, credentials: 'omit', signal,
      redirect: 'error', cache: 'no-store'
    })
    assert.equal(response.headers.get('access-control-allow-origin'), origin)
    assert.equal(response.headers.get('access-control-allow-credentials'), 'true')
    assert.match(response.headers.get('cache-control') ?? '', /no-store/i)
    if (method === 'OPTIONS') {
      assert.equal(response.status, 204)
      assert.equal(response.headers.get('access-control-allow-methods'), 'POST')
      assert.equal(response.headers.get('access-control-allow-headers')?.toLowerCase(), 'x-hrb-logout')
    } else {
      assert.equal(response.status, 401, 'Engine must challenge unsigned session requests')
      assert.equal((await response.json()).error?.json?.data?.code, 'UNAUTHORIZED')
    }
  }
  await Promise.all([
    read(sessionPath),
    ...(scope === 'office' ? [] : [read(summaryPath)]),
    read(logoutPath, 'OPTIONS', {
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'x-hrb-logout'
    }),
  ])
}
if (import.meta.main) await checkSessionContract(process.argv[2], AbortSignal.timeout(5000))
