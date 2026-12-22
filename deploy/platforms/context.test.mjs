import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { prepare } from './context.mjs'

for (const platform of ['office','ledger','house','sawti']) {
  test('isolated container context for ' + platform, t => {
    const root = mkdtempSync(join(tmpdir(), 'hrb-context-'))
    t.after(() => rmSync(root, {recursive:true, force:true}))
    const folder = join(root, platform)
    const sha = '1'.repeat(40)
    const { service } = prepare(platform, sha, folder)
    assert.equal(service, 'hrb-' + platform)
    assert.deepEqual(readdirSync(folder).sort(), ['Dockerfile','cloudbuild.json','dist','server.mjs'])
    const extra = {office:['office-services.mjs'], sawti:['isolate-wav.py']}[platform] || []
    assert.deepEqual(readdirSync(join(folder, 'dist')).sort(), ['index.html','app.js','styles.css', ...extra].sort())
    const config = JSON.parse(readFileSync(join(folder, 'cloudbuild.json')))
    assert.deepEqual(config.images, ['me-central1-docker.pkg.dev/halavhrb/hrb/' + service + ':' + sha + '-$BUILD_ID'])
    assert.equal(config.steps.length, 1)
    assert.throws(() => prepare(platform, sha, folder))
  })
}
test('rejects Business, path injection and mutable labels', () => {
  for (const value of ['../office','business','constructor','smart-house']) {
    assert.throws(() => prepare(value, 'b'.repeat(40), 'unused'))
  }
  assert.throws(() => prepare('office', 'latest', 'unused'))
})
