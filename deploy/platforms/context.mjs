import { copyFileSync, readFileSync, lstatSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'
import { apps as names, selectScope } from '../../shared/app-scopes.mjs'
import { createServer } from './server.mjs'

const root = resolve(import.meta.dirname, '../..')

export function prepare(platform, sha, output) {
  assert(platform !== 'business' && Object.hasOwn(names, platform), 'Unknown standalone platform')
  assert.match(sha, /^[0-9a-f]{40}$/)
  const appScope = selectScope(platform)
  const app = join(root, 'apps', names[platform])
  const assets = ['app.js', 'index.html', 'styles.css']
  if (platform === 'office') assets.push('office-services.mjs')
  if (platform === 'sawti') assets.push('isolate-wav.py')
  const src = join(app, 'dist')
  // Build only the selected frontend. A separate, new upload root prevents stale files.
  execFileSync(process.execPath, [join(app, 'build.mjs')], { cwd: app, env: { ...process.env, VITE_HRB_APP_SCOPE: appScope }, stdio: 'inherit' })
  assert(lstatSync(src).isDirectory())
  assert.deepEqual(readdirSync(src).sort(), assets.sort())
  mkdirSync(output)
  const dir = join(output, 'dist')
  mkdirSync(dir)
  for (const file of assets) {
    const source = join(src, file)
    assert(lstatSync(source).isFile())
    copyFileSync(source, join(dir, file))
  }
  for (const file of ['Dockerfile', 'server.mjs']) copyFileSync(join(import.meta.dirname, file), join(output, file))
  createServer({ platform, appScope, sha, dir })
  const service = 'hrb-' + names[platform]
  const image = 'me-central1-docker.pkg.dev/halavhrb/hrb/' + service + ':' + sha + '-$BUILD_ID'
  // These public assets only total a few KiB compressed. Supply them directly
  // to the regional build without granting project-wide access to a source bucket.
  const files = ['Dockerfile', 'server.mjs', ...assets.map(f => 'dist/' + f)]
  const sources = files.map(f => [f, readFileSync(join(output, f), 'utf8')])
  const payload = gzipSync(JSON.stringify(sources)).toString('base64')
  assert(payload.length < 180000, 'Frontend exceeds inline build size budget')
  const restore = [
    "const fs = require('node:fs')",
    "const bytes = Buffer.from(process.argv.slice(1).join(''), 'base64')",
    "const files = JSON.parse(require('node:zlib').gunzipSync(bytes))",
    "fs.mkdirSync('dist')",
    "for (const [name, data] of files) fs.writeFileSync(name, data, { flag: 'wx' })"
  ].join('\n')
  const config = {
    options: { logging: 'CLOUD_LOGGING_ONLY' },
    steps: [{
      name: 'node:24-bookworm-slim', entrypoint: 'node',
      args: ['-e', restore, ...payload.match(/.{1,3000}/g)]
    }, { name: 'gcr.io/cloud-builders/docker', args: [
      'build', '--platform=linux/amd64', '--build-arg', 'HRB_PLATFORM=' + platform,
      '--build-arg', 'VITE_HRB_APP_SCOPE=' + appScope,
      '--build-arg', 'HRB_SOURCE_SHA=' + sha, '-t', image, '.'
    ] }],
    images: [image], timeout: '600s'
  }
  writeFileSync(join(output, 'cloudbuild.json'), JSON.stringify(config, null, 2) + '\n')
  return { service, assets }
}
if (import.meta.main) prepare(...process.argv.slice(2))
