// Build and engine allowlist. Only the selected values are emitted to a browser.
export const apps = Object.freeze({
  business: 'business', farm: 'farm', office: 'office', ledger: 'ledger',
  house: 'smart-house', sawti: 'sawti'
})
export function originOf(scope) {
  if (!Object.hasOwn(apps, scope)) throw new Error('Unknown app scope')
  return 'https://' + (scope === 'business' ? '' : scope + '.') + 'hrb.it.com'
}
export function selectScope(expected, env = process.env, required = false) {
  if (!Object.hasOwn(apps, expected)) throw new Error('Unknown app scope')
  const actual = env.VITE_HRB_APP_SCOPE
  if ((required || actual !== undefined) && actual !== expected) {
    throw new Error('Expected VITE_HRB_APP_SCOPE=' + expected)
  }
  return expected
}
export const summaryPath = '/api/trpc/scopeIntegrations.summary'
export const sessionPath = '/api/trpc/scopeSession.current'
export const logoutPath = '/api/auth/logout'
