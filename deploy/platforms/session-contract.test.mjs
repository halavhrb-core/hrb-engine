import test from 'node:test'
import assert from 'node:assert/strict'
import { checkSessionContract } from './session-contract.mjs'
import { appScopeBoundary } from '../../server/_core/appScope.ts'

function probe(seen, code = 401) {
  return async (url, opt) => {
    const link = new URL(url)
    assert.equal(link.origin, 'https://hrb.it.com')
    assert.equal(opt.credentials, 'omit')
    assert.equal(opt.redirect, 'error')
    assert(['GET','OPTIONS'].includes(opt.method))
    seen.push([opt.method,link.pathname])
    const headers = new Headers()
    let status = 0
    const res = {
      vary() {}, setHeader(k,v) { headers.set(k,v) },
      status(n) { status = n; return this }, end() {}
    }
    appScopeBoundary({originalUrl:link.pathname,method:opt.method,
      headers:{host:link.host,...Object.fromEntries(new Headers(opt.headers))}},res,() => { status = code })
    const body = status === 204 ? null : JSON.stringify({error:{json:{data:{code:'UNAUTHORIZED'}}}})
    return new Response(body, {status,headers})
  }
}
test('session probe uses CORS without credentials or revoking a session', async () => {
  for (const key of ['farm','ledger','house','sawti','office']) {
    const seen = []
    await checkSessionContract(key, undefined, probe(seen))
    assert.equal(seen.length, key === 'office' ? 2 : 3)
    assert.deepEqual(seen.at(-1), ['OPTIONS','/api/auth/logout'])
  }
})
test('do not promote on a missing, redirecting, open or broken session endpoint', async () => {
  for (const status of [200,302,404,503]) {
    await assert.rejects(checkSessionContract('farm', undefined, probe([], status)))
  }
  await assert.rejects(checkSessionContract('business', undefined, probe([])))
})
