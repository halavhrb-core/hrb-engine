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
  dir = 'dist', platform = process.env.HRB_PLATFORM, sha = process.env.HRB_SOURCE_SHA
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
  assets.set('/', index)
  assets.set('/healthz', {
    type: 'application/json',
    body: Buffer.from(JSON.stringify({ ok: true, platform, sha, scope: 'frontend' }))
  })

  return httpServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Content-Security-Policy', "default-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
    if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405, { Allow: 'GET, HEAD' }).end()
    if (Object.keys(req.headers).some(name => name.startsWith('oai-'))) return res.writeHead(400).end()
    const host = req.headers.host?.toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '')
    if (/(^|\.)hrb\.it\.com$/.test(host) && host !== platform + '.hrb.it.com') {
      return res.writeHead(421).end()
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
