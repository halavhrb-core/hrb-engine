import { createServer as httpServer } from 'node:http'
import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const titles = {
  office: 'دِيوان الأعمال | HRB Office',
  ledger: 'مِيزان | HRB Ledger',
  house: 'مَلاذ | HRB Smart House',
  sawti: 'صَوتي ستوديو | HRB Sawti',
  farm: 'حَصاد | HRB Farms'
}

// Resolve only trusted build-time names. No request path reaches the filesystem.
export function createServer({
  dir = 'dist', appScope = process.env.VITE_HRB_APP_SCOPE, platform = process.env.HRB_PLATFORM, sha = process.env.HRB_SOURCE_SHA
} = {}) {
  if (!Object.hasOwn(titles, platform) || !/^[a-f0-9]{40}$/.test(sha)) {
    throw new Error('Invalid HRB_PLATFORM or HRB_SOURCE_SHA')
  }
  if (!lstatSync(dir).isDirectory()) throw new Error('Invalid dist directory')
  const assets = new Map()
  function load(name, type) {
    const path = join(dir, name)
    const stat = lstatSync(path, { throwIfNoEntry: false })
    if (!stat?.isFile() || !stat.size) throw new Error('Invalid asset ' + name)
    assets.set('/' + name, { type, body: readFileSync(path) })
  }
  load('index.html', 'text/html')
  load('styles.css', 'text/css')
  load('app.js', 'text/javascript')
  if (platform === 'office') load('office-services.mjs', 'text/javascript')
  if (platform === 'sawti') load('isolate-wav.py', 'application/octet-stream')
  const index = assets.get('/index.html')
  if (index.body.toString().match(/<title>([^<]*)<\/title>/i)?.[1] !== titles[platform]) {
    throw new Error('Unexpected platform title')
  }
  const markers = index.body.toString().match(/<meta name="hrb-app-scope" content="[^"]+">/g)
  if (platform !== appScope || markers?.length !== 1 ||
      markers[0] !== '<meta name="hrb-app-scope" content="' + platform + '">' ||
      !assets.get('/app.js').body.toString().startsWith('// HRB_APP_SCOPE:' + platform + '\n')) {
    throw new Error('VITE_HRB_APP_SCOPE does not match built assets')
  }
  if (!index.body.includes('id="hrb-gate"') || !index.body.includes('<template id="hrb-product">') ||
      !assets.get('/app.js').body.includes('https://hrb.it.com/api/trpc/scopeSession.current') ||
      !assets.get('/app.js').body.includes('https://hrb.it.com/login?app=' + platform + '"')) {
    throw new Error('Missing scoped single sign-on')
  }
  assets.set('/', index)
  assets.set('/healthz', {
    type: 'application/json',
    body: Buffer.from(JSON.stringify({ ok: true, platform, sha, scope: 'frontend' }))
  })

  const connect = "'self' https://hrb.it.com/api/trpc/scopeSession.current https://hrb.it.com/api/auth/logout" +
    (platform === 'office' ? '' : ' https://hrb.it.com/api/trpc/scopeIntegrations.summary')
  return httpServer((req, res) => {
    res.setHeader('X-HRB-App-Scope', appScope)
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Content-Security-Policy', "default-src 'self'; connect-src " + connect + "; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
    if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405, { Allow: 'GET, HEAD' }).end()
    if (Object.keys(req.headers).some(name => name.startsWith('oai-'))) return res.writeHead(400).end()
    const host = req.headers.host?.toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '')
    if (host !== platform + '.hrb.it.com' && req.url !== '/healthz') {
      return res.writeHead(421).end()
    }
    // The public shortcut never accepts a user-supplied return URL.
    if (req.url === '/login') {
      return res.writeHead(302, { Location: 'https://hrb.it.com/login?app=' + platform }).end()
    }
    const asset = assets.get(req.url.split('?', 1)[0])
    if (!asset) return res.writeHead(404).end()
    if (asset.type === 'application/octet-stream') res.setHeader('Content-Disposition', 'attachment; filename="isolate-wav.py"')
    res.writeHead(200, {
      'Content-Type': asset.type + '; charset=utf-8',
      'Content-Length': asset.body.length
    })
    res.end(req.method === 'HEAD' ? undefined : asset.body)
  })
}

if (import.meta.main) createServer().listen(Number(process.env.PORT || 8080), '0.0.0.0')
