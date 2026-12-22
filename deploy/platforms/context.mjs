import { copyFileSync, lstatSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { createServer } from './server.mjs'

const root = resolve(import.meta.dirname, '../..')
const names = { office: 'office', ledger: 'ledger', house: 'smart-house', sawti: 'sawti' }
export function prepare(platform, sha, output) {
  assert(Object.hasOwn(names, platform), 'Unknown standalone platform')
  assert.match(sha, /^[0-9a-f]{40}$/)
  const app = join(root, 'apps', names[platform])
  const assets = ['app.js', 'index.html', 'styles.css']
  if (platform === 'office') assets.push('office-services.mjs')
  if (platform === 'sawti') assets.push('isolate-wav.py')
  const src = join(app, 'dist')
  // Build only the selected frontend. A separate, new upload root prevents stale files.
  execFileSync(process.execPath, [join(app, 'build.mjs')], { cwd: app, stdio: 'inherit' })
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
  createServer({ platform, sha, dir })
  const service = 'hrb-' + platform
  const image = 'me-central1-docker.pkg.dev/halavhrb/hrb/' + service + ':' + sha + '-$BUILD_ID'
  const config = {
    options: { logging: 'CLOUD_LOGGING_ONLY' },
    steps: [{ name: 'gcr.io/cloud-builders/docker', args: [
      'build', '--platform=linux/amd64', '--build-arg', 'HRB_PLATFORM=' + platform,
      '--build-arg', 'HRB_SOURCE_SHA=' + sha, '-t', image, '.'
    ] }],
    images: [image], timeout: '600s'
  }
  writeFileSync(join(output, 'cloudbuild.json'), JSON.stringify(config, null, 2) + '\n')
  return { service, assets }
}
if (import.meta.main) prepare(...process.argv.slice(2))
