import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { prepare } from './context.mjs'

for (const platform of ['office','ledger','house','sawti','farm']) {
  test('isolated container context for ' + platform, t => {
    const root = mkdtempSync(join(tmpdir(), 'hrb-context-'))
    t.after(() => rmSync(root, {recursive:true, force:true}))
    const folder = join(root, platform)
    const sha = '1'.repeat(40)
    const { service } = prepare(platform, sha, folder)
    assert.equal(service, platform === 'house' ? 'hrb-smart-house' : 'hrb-' + platform)
    assert.deepEqual(readdirSync(folder).sort(), ['Dockerfile','cloudbuild.json','dist','server.mjs'])
    const extra = {office:['office-services.mjs'], sawti:['isolate-wav.py']}[platform] || []
    assert.deepEqual(readdirSync(join(folder, 'dist')).sort(), ['index.html','app.js','styles.css', ...extra].sort())
    const config = JSON.parse(readFileSync(join(folder, 'cloudbuild.json')))
    assert.deepEqual(config.images, ['me-central1-docker.pkg.dev/halavhrb/hrb/' + service + ':' + sha + '-$BUILD_ID'])
    assert.equal(config.steps.length, 2)
    assert.ok(config.steps[1].args.includes('VITE_HRB_APP_SCOPE=' + platform))
    const page = readFileSync(join(folder,'dist/index.html'), 'utf8')
    const script = readFileSync(join(folder,'dist/app.js'), 'utf8')
    assert.ok(page.includes('<meta name="hrb-app-scope" content="' + platform + '">'))
    assert.ok(script.startsWith('// HRB_APP_SCOPE:' + platform + '\n'))
    assert.ok(script.includes('/api/trpc/scopeIntegrations.summary'))
    const allowed = { farm:['postedEntries'], ledger:['activeFields','openShipmentInvoices'],
      office:['readyCampaigns'], house:['completedTranscriptions'], sawti:['homeAudioSources'] }
    for (const key of Object.values(allowed).flat()) {
      assert.equal(script.includes('"' + key + '"'), allowed[platform].includes(key))
    }
    for (const other of ['office','ledger','house','sawti','farm'].filter(p => p !== platform)) {
      assert.equal((page + script).includes('https://' + other + '.hrb.it.com'), false)
    }
    execFileSync(process.execPath, ['--check', join(folder,'dist/app.js')])
    const restored = join(root, 'workspace')
    mkdirSync(restored)
    assert(config.steps[0].args.every(a => a.length <= 3000))
    execFileSync(process.execPath, config.steps[0].args, { cwd: restored })
    assert.deepEqual(readdirSync(restored).sort(), ['Dockerfile','dist','server.mjs'])
    assert.deepEqual(readdirSync(join(restored, 'dist')).sort(), readdirSync(join(folder, 'dist')).sort())
    for (const file of ['Dockerfile','server.mjs', ...readdirSync(join(folder, 'dist')).map(f=>'dist/'+f)]) {
      assert.deepEqual(readFileSync(join(restored, file)), readFileSync(join(folder, file)))
    }
    assert.throws(() => prepare(platform, sha, folder))
  })
}
test('rejects Business, path injection and mutable labels', () => {
  for (const value of ['../office','business','constructor','smart-house']) {
    assert.throws(() => prepare(value, 'b'.repeat(40), 'unused'))
  }
  assert.throws(() => prepare('office', 'latest', 'unused'))
})
