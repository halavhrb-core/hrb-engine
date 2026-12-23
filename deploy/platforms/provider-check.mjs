import { apps, originOf } from '../../shared/app-scopes.mjs'

const engine = originOf('business')
const microsoftPath = '/api/auth/oauth/microsoft'

// Validate only the engine's first response. Never follow a provider URL,
// retain the transaction, or emit response data (including cookies and state).
function started(response, google) {
  if (response.status !== 302) return false
  const url = new URL(response.headers.get('location'))
  const query = url.searchParams
  const cookie = google ? 'oauth_state=' : '__Host-ms_oauth_tx='
  const callback = google ? '/api/auth/callback/google' : '/api/auth/microsoft/callback'
  if (url.username || url.password || url.hash ||
      query.get('response_type') !== 'code' || query.get('redirect_uri') !== engine + callback ||
      !query.get('client_id') || !query.get('state') || !query.get('code_challenge') ||
      query.get('code_challenge_method') !== 'S256' ||
      !response.headers.getSetCookie().some(c => c.startsWith(cookie) && c.split(';')[0].length > cookie.length)) return false
  return google
    ? url.origin === 'https://accounts.google.com' && url.pathname === '/o/oauth2/v2/auth'
    : url.origin === 'https://login.microsoftonline.com' && !!query.get('nonce') &&
      /^\/(common|consumers|[\da-f-]{36})\/oauth2\/v2\.0\/authorize$/i.test(url.pathname)
}

export async function checkProviders(scope, signal, send = fetch) {
  if (!Object.hasOwn(apps, scope) || scope === 'business') throw new Error('Expected specialist scope')
  async function read(path, decode = r => r.status === 200 ? r.json() : null) {
    try {
      const response = await send(engine + path, {
        method: 'GET', redirect: 'manual', credentials: 'omit', cache: 'no-store', signal
      })
      return await decode(response)
    } catch {
      // One failed transport or invalid response must not mask an independent route.
      return null
    }
  }

  // Mirror the web LoginPage. Microsoft readiness is a separate public tRPC
  // query. The legacy methods.microsoft flag is always true, even when disabled.
  const [page, methods, google, microsoft] = await Promise.all([
    read('/login?app=' + scope, async r => r.status === 200 &&
      /<meta\s+name="hrb-app-scope"\s+content="business"\s*\/?>/.test(await r.text())),
    read('/api/auth/methods'),
    read('/api/auth/providers').then(p => p?.google?.configured === true &&
      read('/api/auth/oauth/google', r => started(r, true))),
    read('/api/trpc/msOAuth.getLoginUrl').then(p => {
      const ms = p?.result?.data?.json
      return ms?.enabled === true && ms.url === microsoftPath && read(microsoftPath, r => started(r, false))
    })
  ])
  if (!page) throw new Error('Central login page unavailable')

  // Password and OTP routes require a POST to exercise. Report configuration
  // separately from OAuth transport and never create a session or send a code.
  const configured = []
  if (typeof methods?.password === 'boolean' && typeof methods.emailOtp?.configured === 'boolean') {
    if (methods.password) configured.push('password')
    if (methods.emailOtp.configured) configured.push('emailOtp')
    if (methods.phoneOtp?.configured === true) configured.push('phoneOtp')
  }
  const oauthStarted = []
  if (google) oauthStarted.push('google')
  if (microsoft) oauthStarted.push('microsoft')
  if (!configured.length && !oauthStarted.length) throw new Error('No configured local login or reachable OAuth start')
  return { configured, oauthStarted, loginVerified: false }
}

if (import.meta.main) {
  try {
    console.log('Central login preflight', await checkProviders(process.argv[2], AbortSignal.timeout(5000)))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
