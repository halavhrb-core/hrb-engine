// Run after the five independent builds with Node 24 and Playwright Chromium.
// All network requests are intercepted. No real account or service is contacted.
import { chromium } from '@playwright/test'
import { once } from 'node:events'
import { request } from 'node:http'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { apps, originOf, logoutPath, summaryPath, sessionPath } from '../../shared/app-scopes.mjs'
import { createServer } from './server.mjs'

const browser = await chromium.launch()
const keys = { farm:'postedEntries', ledger:'activeFields', sawti:'homeAudioSources', house:'completedTranscriptions' }
const root = join(import.meta.dirname, '../../apps')
const service = originOf('business')
async function run(scope, width) {
  const host = originOf(scope)
  const server = createServer({
    dir: join(root, apps[scope], 'dist'), platform: scope, appScope: scope, sha: 'e'.repeat(40),
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const page = await browser.newPage({viewport:{width, height:850}, serviceWorkers:'block'})
  const errors = []
  let status = 401, owner = 'a', pendingLogout = false, metrics = 0, reads = 0
  page.on('pageerror', err => errors.push(err.message))
  page.on('dialog', d => d.accept())
  page.setDefaultTimeout(5000)
  await page.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url())
    if (url.origin === host) {
      const result = await new Promise((resolve, reject) => {
        const op = request({ hostname:'127.0.0.1', port:server.address().port,
          path:url.pathname + url.search, headers:{host:url.host} }, res => {
          const parts = []
          res.on('data', x => parts.push(x))
          res.on('end', () => resolve({status:res.statusCode, headers:res.headers, body:Buffer.concat(parts)}))
        })
        op.on('error', reject).end()
      })
      return route.fulfill(result)
    }
    if (url.origin !== service || url.search || ![sessionPath,summaryPath,logoutPath].includes(url.pathname)) {
      errors.push('Unexpected destination ' + url.origin + url.pathname)
      return route.abort()
    }
    const headers = {'access-control-allow-origin':host, 'access-control-allow-credentials':'true',
      'access-control-allow-methods':'POST', 'access-control-allow-headers':'X-HRB-Logout'}
    if (req.method() === 'OPTIONS') return route.fulfill({status:204, headers})
    if (req.headers().authorization || req.postData()) errors.push('Client sent credentials or body')
    if (url.pathname === logoutPath) {
      assert.equal(req.method(), 'POST')
      assert.equal(req.headers()['x-hrb-logout'], '1')
      pendingLogout = true
      status = 401
      return route.fulfill({headers, json:{success:true}})
    }
    if (url.pathname === summaryPath) metrics++
    else reads++
    const binding = owner.repeat(64)
    const json = url.pathname === summaryPath ? {binding,metrics:[{key:keys[scope],count:19}]}
      : {scope, signedIn:true, allowed:status === 200, binding}
    return route.fulfill({status, headers, json:{result:{data:{json}}}})
  })
  try {
    await page.goto(host, {waitUntil:'commit'})
    await page.locator('#hrb-enter').waitFor()
    assert.equal(await page.locator('main').count(),0)
    assert.equal(await page.locator('#hrb-enter').getAttribute('href'), service + '/login?app=' + scope)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    status = 403
    await page.locator('#hrb-retry').click()
    await page.locator('#hrb-leave').waitFor()
    assert.equal(await page.locator('main').count(),0)
    status = 200
    await page.locator('#hrb-retry').click()
    await page.locator('main').waitFor()
    assert.equal(metrics,0)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    if (keys[scope]) {
      await page.locator('#scope-read').click()
      await page.waitForFunction(() => document.querySelector('#scope-result').textContent.includes(' — '))
      assert.equal(metrics,1)
    } else assert.equal(await page.locator('#scope-read').count(),0)
    // Simulate account switch in an adjacent tab.
    await page.evaluate(() => { document.body.dataset.oldAccount = '1' })
    const before = reads
    owner = 'b'
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await page.waitForFunction(() => !document.body.dataset.oldAccount && document.querySelector('main'))
    assert.ok(reads >= before + 2)
    assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0)
    await page.locator('#hrb-leave').click()
    await page.locator('#hrb-enter').waitFor()
    assert.ok(pendingLogout)
    assert.equal(await page.locator('main').count(),0)
    assert.deepEqual(errors,[])
    console.log(scope, width, 'session, permissions, account switch and sign-out passed')
  } finally {
    await page.close()
    server.close()
  }
}

try {
  for (const width of [390,1280]) for (const scope of ['farm','office','house','ledger','sawti']) {
    await run(scope,width)
  }
} finally {
  await browser.close()
}
