import test from 'node:test'
import assert from 'node:assert/strict'
import { checkProviders } from './provider-check.mjs'

const engine = 'https://hrb.it.com'
const page = '/login?app=farm'
const methods = '/api/auth/methods'
const providers = '/api/auth/providers'
const microsoft = '/api/trpc/msOAuth.getLoginUrl'
const googleStart = '/api/auth/oauth/google'
const msStart = '/api/auth/oauth/microsoft'
const msResult = url => Response.json({ result: { data: { json: { enabled: !!url, url } } } })
const local = method => Response.json({
  password: method === 'password', microsoft: true,
  emailOtp: { configured: method === 'emailOtp' }, phoneOtp: { configured: method === 'phoneOtp' }
})

function probe(overrides, seen = []) {
  const routes = {
    [page]: new Response('<html><meta name="hrb-app-scope" content="business"></html>'),
    [methods]: local(), [providers]: Response.json({ microsoft: { configured: true } }),
    [microsoft]: msResult(null), ...overrides
  }
  return checkProviders('farm', undefined, async (url, options) => {
    seen.push({ url, options })
    const response = routes[url.slice(engine.length)]
    if (!response) throw new Error('private transport detail')
    return response
  })
}

function start(isGoogle, wrong = '') {
  const url = new URL(isGoogle ? 'https://accounts.google.com/o/oauth2/v2/auth'
    : 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize')
  url.search = new URLSearchParams({
    state: 'private-state', client_id: 'private-id', response_type: 'code',
    code_challenge: 'challenge', code_challenge_method: 'S256', nonce: 'nonce',
    redirect_uri: engine + (isGoogle ? '/api/auth/callback/google' : '/api/auth/microsoft/callback')
  })
  if (wrong === 'host') url.hostname += '.example.org'
  if (wrong === 'callback') url.searchParams.set('redirect_uri', engine + '/wrong')
  const headers = new Headers({ location: url.href })
  if (wrong !== 'cookie') headers.set('set-cookie', (isGoogle ? 'oauth_state' : '__Host-ms_oauth_tx') +
    '=private-cookie; Path=/; Secure; HttpOnly; SameSite=Lax')
  return new Response(null, { status: 302, headers })
}

test('only anonymous GETs to fixed engine entry points, reporting no OAuth state or actual login', async () => {
  const seen = []
  assert.deepEqual(await probe({
    [providers]: Response.json({ google: { configured: true } }), [googleStart]: start(true),
    [microsoft]: msResult(msStart), [msStart]: start(false)
  }, seen), { configured: [], oauthStarted: ['google', 'microsoft'], loginVerified: false })
  assert.deepEqual(seen.map(x => x.url).sort(),
    [page, methods, providers, microsoft, googleStart, msStart].map(p => engine + p).sort())
  for (const { options } of seen) {
    assert.deepEqual(options, { method: 'GET', credentials: 'omit', redirect: 'manual', cache: 'no-store', signal: undefined })
  }
})

test('one configured local route is sufficient even if Google returns 503, with no OTP sent', async () => {
  for (const name of ['password', 'emailOtp', 'phoneOtp']) {
    const seen = []
    assert.deepEqual(await probe({
      [methods]: local(name), [providers]: Response.json({ google: { configured: true } }),
      [googleStart]: new Response('unavailable', { status: 503 })
    }, seen), { configured: [name], oauthStarted: [], loginVerified: false })
    assert.equal(seen.length, 5)
  }
})

test('each advertised OAuth route independently works if local methods are unavailable', async () => {
  assert.deepEqual((await probe({
    [methods]: null, [providers]: Response.json({ google: { configured: true } }), [googleStart]: start(true)
  })).oauthStarted, ['google'])
  assert.deepEqual((await probe({
    [methods]: new Response('not json'), [microsoft]: msResult(msStart), [msStart]: start(false)
  })).oauthStarted, ['microsoft'])
})

test('disabled local methods and failed Google starts block release despite legacy Microsoft flags', async () => {
  for (const response of [null, new Response('private-error', { status: 503 }), new Response('SPA'),
    start(true, 'host'), start(true, 'callback'), start(true, 'cookie')]) {
    await assert.rejects(probe({
      [providers]: Response.json({ google: { configured: true }, microsoft: { configured: true } }),
      [googleStart]: response
    }), { message: 'No configured local login or reachable OAuth start' })
  }
})

test('reject malformed UI flags, off-origin links, bad scopes and broken central login pages', async () => {
  const seen = []
  await assert.rejects(probe({
    [methods]: Response.json({ password: 'false', emailOtp: { configured: true } }),
    [microsoft]: msResult('https://example.org/login')
  }, seen), /No configured/)
  assert.equal(seen.length, 4)
  for (const scope of ['business', 'unknown']) await assert.rejects(checkProviders(scope, undefined, () => seen.push(scope)), /scope/)
  assert.equal(seen.length, 4)
  for (const broken of [new Response('up'), Response.redirect(engine), null]) {
    await assert.rejects(probe({ [page]: broken, [methods]: local('password') }), /Central login page unavailable/)
  }
})
