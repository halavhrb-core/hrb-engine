// Offline checks on the original R3 archive. No database connection or activation.
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve,join} from 'node:path'
import assert from 'node:assert/strict'
import {sha} from '../sectors/primitives.mjs'
import {audit} from '../auditor/audit.mjs'
const root=fileURLToPath(new URL('../../',import.meta.url))
assert(process.argv[2],'delivery directory required')
const delivery=resolve(process.argv[2])
const matrix=join(delivery,'r3/matrix')
const read=p=>readFileSync(p,'utf8')
const load=p=>JSON.parse(read(p))
const local=p=>join(root,'autonomy',p)
const raw=load(join(matrix,'daily-batch.json'))
const {receipt_sha256,observed_at,...archived}=load(local('auditor/receipt.json'))
assert.equal(receipt_sha256,sha({...archived,observed_at}))
assert.deepEqual(await audit(matrix,root,true),archived)
assert.equal(archived.production_decision,'REJECT')
const {sha256,...r}=load(local('relay/receipt.json'))
assert.equal(sha(r),sha256)
for(const f of ['index.mjs','install.sql','bind.sql','relay.test.mjs','test-lab.sh']){
 assert.equal(sha(read(local('relay/'+f))),r.sources[f])
}
assert.deepEqual([r.agent,r.approvedDigest,r.build,r.rows.length,r.production,r.recovered,r.repeatedRecovery,r.replayed,
 r.concurrentReaders,r.foreignRows,r.externalDestinations,r.leaseSeconds],['integrations',sha(raw),archived.build,29,false,1,0,29,12,0,0,60])
assert.equal(r.scope,'LOCAL_POSTGRESQL_SYNTHETIC')
assert(r.retryElapsed>0)
assert.equal(new Set(r.rows.map(x=>x.event_id)).size,29)
assert.equal(r.rows.filter(x=>x.attempts===1).length,28)
assert.equal(r.rows.filter(x=>x.attempts===2).length,1)
for(const a of r.rows){
 const match=raw.find(x=>x.request_id===a.event_id)
 assert.equal(sha(match.receipt),a.digest)
 assert(Date.parse(a.received_at)<=Date.parse(a.delivered_at))
}
const checkLog=read(join(delivery,'r3/proof/run.log'))
assert.equal(checkLog.match(/^\d+\|success$/gm)?.length,16)
assert(checkLog.includes('n8n unfinished or failed rows 0')&&checkLog.includes('accepted=59 attempts=59 daily=1 admissions=1711'))
for(const [path,n] of [['operations/recovery.tap',4],['auditor/tests.tap',19],['relay/relay.tap',9]]){
 const tap=read(local(path))
 assert.doesNotMatch(tap,/not ok |# SKIP\b|# TODO .*\w|Bail out!/)
 for(const [k,v] of [['pass',n],['tests',n],['fail',0],['cancelled',0],['skipped',0],['todo',0]]){
   assert.deepEqual(tap.split('\n').filter(x=>x.startsWith('# '+k+' ')),['# '+k+' '+v])
 }
}
console.log(JSON.stringify({build:r.build,scope:r.scope,agent:archived.agent_id,inputs:archived.explicit_batch.inputs_recomputed,
 dailyAnswers:archived.daily_summary.verified_daily_outputs,acknowledged:r.rows.length,productionApproved:false}))
