import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { spawnSync } from 'node:child_process'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const script = read('./release.sh')
const scripts = JSON.parse(read('../../package.json')).scripts

test('six explicit targets, no wildcard deployment', () => {
  assert.deepEqual(Object.keys(scripts).filter(k => k.startsWith('deploy:')).sort(),
    ['business', 'farm', 'house', 'ledger', 'office', 'sawti'].map(p => 'deploy:' + p))
  for (const p of ['business','farm','ledger','house','office','sawti']) {
    const dir = p === 'house' ? 'smart-house' : p
    const service = p === 'business' ? 'hrb-engine' : 'hrb-' + dir
    assert.equal(scripts['deploy:' + p], 'bash apps/' + dir + '/deploy.sh')
    const env = { ...process.env, VITE_HRB_APP_SCOPE: p === 'farm' ? 'business' : 'farm' }
    assert.equal(spawnSync('bash', ['-c', script, 'release.sh', p, service], {env}).status, 2)
    const entry = read('../../apps/' + dir + '/deploy.sh')
    assert.ok(entry.endsWith('exec bash deploy/platforms/release.sh ' + p + ' ' + service + '\n'))
    assert.equal(spawnSync('bash', ['-c', script, 'release.sh', p, 'hrb-foreign']).status, 2)
    assert.equal(spawnSync('bash', ['-c', entry, 'deploy.sh', 'all']).status, 2)
    assert.equal(scripts['build:' + p], 'node scripts/run-scoped-build.mjs ' + p)
  }
  for (const p of ['all', 'hrb-engine', '../ledger']) {
    assert.equal(spawnSync('bash', ['-c', script, 'release.sh', p]).status, 2)
  }
})
test('Doha only and release identity checks remain in force', () => {
  assert.match(script, /project=halavhrb\nregion=me-central1/)
  assert.doesNotMatch(script, /me-central2|europe-west|--allow-unauthenticated|--to-latest/)
  assert.match(script, /--ingress=internal-and-cloud-load-balancing --no-invoker-iam-check/)
  assert.match(script, /gcloud builds submit --no-source/)
  assert.match(script, /--to-revisions="\$previous=100"/)
  const standalone = script.slice(script.indexOf('work=$(mktemp'))
  assert.doesNotMatch(standalone, /hrb-engine|deploy:business|apps\/business/)
  const business = read('../../scripts/build-hrb705-image.sh')
  assert.match(business, /apps\/business\/index.html apps\/business\/main.ts/)
  assert.doesNotMatch(business, /apps\/(office|ledger|smart-house|sawti|farm)\//)
})

test('specialist deployment checks engine compatibility before posting a build', () => {
  const probe = script.indexOf('node deploy/platforms/session-contract.mjs "$platform"')
  const login = script.indexOf('node deploy/platforms/provider-check.mjs "$platform"')
  assert.ok(probe > script.indexOf('exit 0\nfi') && probe < login && login < script.indexOf('gcloud builds submit'))
  assert.match(script, /deploy\/platforms\/session.mjs shared\/app-scopes.mjs/)
})
