import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {build} from '../run.mjs'
import {prepare} from '../transport/migrate.mjs'
import {dailySummary} from '../transport/receipt.mjs'
import {isolatedEvents} from './project-office.mjs'
import {upgrade,verifiedBindings} from '../closure/upgrade30.mjs'
const dir=process.argv[2]
assert(dir,'Pass the delivery directory')
const read=f=>readFileSync(join(dir,f))
const local=f=>readFileSync(new URL('../../'+f,import.meta.url))
const json=f=>JSON.parse(read('r2/'+f+'.json'))
const evidence=f=>json('proof/'+f)
const sha=x=>createHash('sha256').update(x).digest('hex')
const csv=evidence('csv-proof')
const tables=read('r2/n8n/tables.json')
assert.equal(sha(tables),csv.sha256)
const projected=isolatedEvents(tables)
assert.deepEqual(projected.links.map(link=>link.binding),verifiedBindings)
assert.deepEqual(projected.links.map(link=>[link.tests,link.identical_report_bytes]),[[25,false],[27,false]])
const plan=prepare(JSON.parse(tables),JSON.parse(read('closure-fixed.json')),
 JSON.parse(local('integrations/n8n/workflows/hrb-private-agents-and-runtime.json')))
const migration=evidence('migration')
assert.equal(plan.sha256,migration.plan_sha256)
assert.deepEqual(plan.hashes,migration.hashes)
assert.deepEqual([migration.workflows,migration.active,migration.synthetic_rows,migration.credentials],[4,0,0,3])
for(const t of plan.tables){
 assert.equal(sha(read('r2/n8n/source/'+t.name+'.csv')),csv.tables[t.name].csv_sha256)
 assert.equal(t.rows.length,migration.tables[t.name])
}
const projection=evidence('projection')
assert.deepEqual(projected,projection.projection)
assert.equal(projection.cloudWrites,0)
assert.deepEqual(projection.checked,[{ticket:'OFFICE-01',build:'verified-build'},{ticket:'OFFICE-14',build:'different-build'}])
for (const [runs,closed,change] of [[evidence('runs').runs,0,11],[projection.runs,2,2]]){
 assert.equal(runs.length,2)
 assert.deepEqual(runs.map(r=>r.changed),[change,0])
 for(const run of runs)assert.deepEqual([run.checked,run.docsMatched,run.passed,run.matched,run.technicalClose,run.pending,run.published],
  [11,11,3,1,closed,11-closed,false])
}
// Reconstruct the second archive independently. Its first four tables are
// the same source rows, never additional events or additional ticket closures.
const original=read('r2/n8n/workflow-upstream.json.archive')
const workflow=read('r2/closure30.json')
const wf=upgrade(original)
assert.equal(workflow.toString(),JSON.stringify(wf,null,2)+'\n')
const checked=evidence('closure30-tests')
assert.deepEqual([checked.source_sha256,checked.output_sha256,checked.pass,checked.failed,checked.skipped],
 [sha(original),sha(workflow),30,0,0])
const raw30=read('r2/n8n/tables30.json')
const csv30=evidence('csv30')
assert.equal(sha(raw30),csv30.sha256)
assert.equal(csv30.sha256,'5509f9ee9bc36662ea6e76b8a26e5f215a91916b78d2683a288857745573be9d')
const tables30=JSON.parse(raw30)
assert.deepEqual(tables30.slice(0,4),JSON.parse(tables))
const next=prepare(tables30,wf,JSON.parse(local('integrations/n8n/workflows/hrb-private-agents-and-runtime.json')))
const readback=evidence('parity/migration')
assert.equal(next.sha256,readback.plan_sha256)
assert.deepEqual(next.hashes,readback.hashes)
assert.deepEqual([readback.workflows,readback.active,readback.synthetic_rows,readback.credentials,readback.original_credentials_exported],[4,0,0,3,0])
assert.deepEqual(readback.ledgerLocalGate,{guest_denied:2,invalid_denied:2,authorized_hashes:2})
assert.deepEqual(readback.tables,{...migration.tables,HRB_Release_Parity:4})
assert.equal(next.tables.length,5)
for(const t of next.tables){
 assert.equal(sha(read('r2/n8n/source/'+t.name+'.csv')),csv30.tables[t.name].csv_sha256)
 assert.equal(t.rows.length,readback.tables[t.name])
}
assert.deepEqual(next.tables.at(-1).rows.map(x=>x.sourceCreatedAt),tables30.at(-1).rows.map(x=>x.createdAt))
const metadata=json('parity/metadata')
assert.equal(metadata.workflow.sha256,sha(original))
assert.equal(metadata.live_verification,false)
assert.equal(metadata.responses.length,3)
for(const r of metadata.responses)assert.equal(r.body_sha256,sha(read('r2/parity/'+r.filename)))
const baseline=evidence('parity/runs')
const extra=evidence('parity/projection')
assert.deepEqual([baseline.active,baseline.cloudExecutions,extra.cloudWrites],[0,0,0])
assert.deepEqual(extra.projection,projected)
assert.deepEqual(extra.checked,[{ticket:'OFFICE-01',build:'verified-build'},{ticket:'OFFICE-14',build:'prior-release'}])
const both=[...baseline.runs,...extra.runs]
assert.deepEqual(both.map(x=>x.id),['1','2','3','4'])
assert.deepEqual(both.map(x=>x.changed),[11,0,2,0])
assert.deepEqual(both.map(x=>x.technicalClose),[0,0,2,2])
for(const r of both){
 assert.deepEqual([r.origin,r.state,r.checked,r.docsMatched,r.passed,r.matched,r.liveMatched,r.pending,r.published],
  ['manual','offline-replayed',11,11,3,1,0,11-r.technicalClose,false])
 assert.deepEqual(r.parity.map(x=>x.app),['office','ledger'])
 for(const item of r.parity){
  assert.deepEqual([item.ok,item.issues],[true,[]])
  assert.equal(item.head,metadata.responses.find(x=>x.app===item.app).source_commit)
 }
}
const model=evidence('real-model'), lab=evidence('lab-receipt')
assert.equal(lab.model.sha256,'d2387ca2dbfee2ffabce7120d3770dadca0b293052bc2f0e138fdc940d9bc7b5')
assert.equal(sha(read('r2/model/upstream-b11548.tar.gz')),lab.source.sha256)
assert.equal(lab.model.sha256,read('r2/proof/weights.log').toString().trim())
assert.equal(lab.host_install,false)
assert.equal(lab.tests.pass,4)
assert.deepEqual([model.model_connections,model.foreign_denials,model.external_cost_sar,model.skipped,model.failed],[3,3,0,0,0])
for(const [name,hash] of Object.entries(model.artifacts))assert.equal(sha(local('autonomy/builders/'+name)),hash)
assert.equal(model.events.length,6)
for(const {receipt,...e} of model.events)assert.equal(sha(JSON.stringify(e)),receipt)
for(const q of model.verified){
 const e=model.events.find(x=>x.receipt===q.receipt)
 assert.equal(e.request_id,q.request_id)
 assert.equal(e.error,null)
 assert.equal(sha('Gate 4'),q.answer_sha256)
}
const dialog=JSON.parse(local('autonomy/dialog/receipt.json'))
assert.equal(sha(JSON.stringify(dialog.manifest)),dialog.source_sha256)
for(const [name,hash] of Object.entries(dialog.manifest))assert.equal(sha(local('autonomy/dialog/'+name)),hash)
assert.deepEqual([dialog.concurrentFirstTurnRequests,dialog.firstTurnExecutions,dialog.turns,dialog.persistedMessages,dialog.foreignRows,dialog.paidCalls],[12,1,2,4,0,0])
assert.equal(dialog.claims.length,2)
for(const q of dialog.claims){
 assert.equal(q.mode,'qwen')
 assert.equal(q.final,true)
 assert.equal(q.external_calls,0)
 assert.equal(q.answer_sha256,sha(q.answer))
 assert.equal(q.answer_sha256,q.source_sha256)
 assert.equal(q.model,model.model)
}
const executor=json('matrix/n8n-executor'),coord=json('matrix/coordinator')
const batch=json('matrix/n8n-batch')
const ids=JSON.parse(local('config/source-bound-agents.json')).agents.map(a=>a.id)
assert.deepEqual(executor.summary.receipts,coord.receipts)
assert.equal(executor.workflow_sha256,sha(local('integrations/n8n/workflows/hrb-private-agents-and-runtime.json')))
assert.equal(coord.worker_sha256,sha(local('scripts/hrb-coordinator.py')))
assert.equal(coord.live_business_execution,false)
assert.equal(coord.build,build)
assert.equal(coord.external_calls,0)
assert.deepEqual(executor.concurrency,{sent:12,accepted:1,duplicates:11})
assert.deepEqual([executor.batch,executor.operations,executor.missing,executor.duplicate_executions,executor.replays],[29,841,0,0,29])
const report=dailySummary({day:coord.day,build,results:batch},ids)
assert.equal(report.operations,841)
for(const r of batch){
 assert.equal(r.request_id,'lab-'+r.agent_id)
 assert.equal(r.receipt.build,build)
 assert.equal(r.receipt.external_calls,0)
 assert.equal(r.receipt.synthetic,true)
 const outputs=JSON.parse(r.answer)
 assert.equal(outputs.length,29)
 r.receipt.children.forEach((c,i)=>assert.equal(c.output_sha256,sha(JSON.stringify(outputs[i]))))
}
const log=read('r2/proof/n8n-replay.log').toString()
assert.equal(log.match(/^\d+\|success$/gm).length,16)
assert(log.includes('n8n unfinished or failed rows 0')&&log.includes('accepted=59 attempts=59 daily=1 admissions=1711'))
console.log(JSON.stringify({scope:'ISOLATED_R2',build,tableRows:next.tables.flatMap(t=>t.rows).length,sourceClosed:0,localOfficeProjection:extra.checked,offlineParity:2,liveParity:0,realModelCapabilities:model.verified.map(x=>x.id),messages:dialog.persistedMessages,batch:batch.length,verifiedOutputs:report.operations,production:false}))
