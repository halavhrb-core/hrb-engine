// Read-only offline receipt verifier. No cluster, port or credentials needed.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {checkedInput} from './recovery.mjs'
const [input,receipt=process.env.HRB_OPS_RECEIPT]=process.argv.slice(2)
const root=process.env.HRB_OPS_REPOSITORY||fileURLToPath(new URL('../../',import.meta.url))
const bytes=f=>createHash('sha256').update(f).digest('hex')
const hash=x=>bytes(JSON.stringify(x))
const original=readFileSync(input)
const snapshot=checkedInput(original)
const {receipt_sha256,...r}=JSON.parse(readFileSync(receipt||new URL('receipt.json',import.meta.url)))
assert.equal(receipt_sha256,hash(r))
assert.equal(r.scope,'ISOLATED_OWNER_ARCHIVE_ONLY')
assert.equal(r.agent,'platform-maintenance')
assert.equal(r.source_archive_sha256,bytes(original))
assert.match(r.source_commit,/^[a-f0-9]{40}$/)
assert.match(r.backup_sha256,/^[a-f0-9]{64}$/)
assert(r.backup_bytes>0&&Date.parse(r.finished)>=Date.parse(r.started))
const sources=['config/source-bound-agents.json','autonomy/sectors/index.mjs','autonomy/sectors/primitives.mjs','autonomy/sectors/operations.mjs','autonomy/sectors/knowledge.json']
const manifest=Object.fromEntries(sources.map(p=>[p,bytes(readFileSync(resolve(root,p)))]))
manifest['autonomy/operations/recovery.mjs']=bytes(readFileSync(new URL('recovery.mjs',import.meta.url)))
assert.deepEqual(manifest,r.manifest)
const registry=JSON.parse(readFileSync(resolve(root,sources[0])))
assert.equal(hash(registry.agents.find(x=>x.id===r.agent)),r.identity_sha256)
const content=Object.fromEntries(snapshot.map(({name,rows,sha256})=>[name,{rows,sha256}]))
assert.deepEqual(r.table_checks,content)
for(const key of ['baseline_sha256','restored_sha256','recovered_sha256'])assert.equal(r[key],hash(content))
assert.deepEqual([r.rows,r.recovered_rows,r.committed_loss_rows,r.damaged_dump,r.failed_candidate,r.decision_unverified],[48,48,1,'REJECTED','ROLLED_BACK','HOLD'])
assert.equal(r.isolation.length,3)
for(const gate of r.isolation)assert.deepEqual(gate,{tables_read:5,foreign_rows:0,denied_writes:5})
assert.deepEqual([r.postgres.loopback_only,r.postgres.restricted,r.production_verified,r.production_writes,r.off_host_calls,r.permanent_backup],[true,true,false,0,0,false])
assert.equal(new Set(r.checks).size,13)
const {execute}=await import(pathToFileURL(resolve(root,sources[1])).href)
const repair=hash([r.backup_sha256,r.baseline_sha256,r.recovered_sha256,r.checks.slice(0,-2)])
const tenantId='private-recovery'
const replay=execute(r.agent,{tenantId,source:r.source_commit,build:null,server:null,services:[{id:'HRB705',http:null,healthy:null}],
 backup:{hash:r.baseline_sha256,restoredHash:r.recovered_sha256,rehearsed:true},repair},{tenantId})
assert.deepEqual(replay,r.review)
assert.equal(replay.result.action,'ROLLBACK_REVIEW')
console.log(JSON.stringify({receipt_sha256,agent:r.agent,verified_archived_rows:r.rows,repair,production_verified:false}))
