// Restricted to the disposable exercise. Never export an operational tenant.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import pg from 'pg'
import {build,today} from '../run.mjs'
import {sha} from '../sectors/primitives.mjs'
import {dailySummary} from '../transport/receipt.mjs'
const root=process.env.HRB_PROOF_DIR
const url=new URL(process.env.DATABASE_URL)
assert.equal(url.href,'postgresql://agent@127.0.0.1:54923/hrb_guard_test')
assert.equal(process.env.HRB_LAB,'1')
assert.equal(process.env.HRB_LOCAL_TENANT,'lab-a')
const read=f=>JSON.parse(readFileSync(join(root,f+'.json')))
const write=(f,v)=>writeFileSync(join(root,f+'.json'),JSON.stringify(v,null,2)+'\n',{flag:'wx',mode:0o600})
const owner=read('n8n-executor').summary
const coordinator=read('coordinator')
const day=today()
const ids=JSON.parse(readFileSync(new URL('../../config/source-bound-agents.json',import.meta.url))).agents.map(a=>a.id)
const db=new pg.Client({connectionString:url.href})
await db.connect()
try{
 await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
 const {rows:[session]}=await db.query("select current_database() db, current_user login, set_config('hrb.local_tenant','lab-a',true)")
 assert.deepEqual([session.db,session.login],['hrb_guard_test','agent'])
 const {rows:days}=await db.query("select ids,build from hrb_local.daily where tenant='lab-a' and day=$1",[day])
 assert.equal(days.length,1)
 assert.equal(days[0].build,build)
 assert.deepEqual(days[0].ids,ids.map(id=>'daily-'+day+'-'+id))
 const {rows}=await db.query(`select q.agent, q.request_id, q.result,q.attempts,q.state,q.payload,q.digest,
 s.digest source,s.payload input from hrb_local.requests q join hrb_local.approved s
 on s.tenant=q.tenant and s.agent=q.agent where q.tenant='lab-a' and s.day=$1
 and s.synthetic is true and s.revoked is false and s.expires>transaction_timestamp()
 and q.request_id=any($2::text[]) order by array_position($2::text[],q.request_id)`,[day,days[0].ids])
 assert.equal(rows.length,29)
 const {rows:keys}=await db.query("select action, operation_id from hrb_n8n_guard.admissions where tenant_id='lab-a'")
 const guards=new Map(keys.map(k=>[k.operation_id,k.action]))
 const saved=[],admitted=new Set()
 for(const [i,row] of rows.entries()){
  const {request_id,agent,result}=row
  assert.deepEqual([request_id,agent,row.attempts,row.state],[days[0].ids[i],ids[i],1,'succeeded'])
  const payload=JSON.parse(row.payload)
  assert.equal(sha(row.payload),row.digest)
  assert.equal(sha(row.input),row.source)
  assert.deepEqual([payload.id,payload.rid,payload.build,payload.day,payload.source],[agent,request_id,build,day,row.source])
  assert.deepEqual(payload.operations,JSON.parse(row.input))
  assert.deepEqual([result.request_id,result.agent_id,result.receipt.synthetic,result.receipt.external_calls,result.receipt.build],[request_id,agent,true,0,build])
  const answers=JSON.parse(result.answer)
  assert.equal(answers.length,29)
  assert.equal(result.receipt.children.length,29)
  for(const [n,child] of result.receipt.children.entries()){
   const operationId=sha(['lab-a',request_id,agent,n])
   assert.equal(child.operation_id,operationId)
   assert.equal(guards.get(operationId),'hrb.local.'+agent)
   assert.equal(child.source_sha256,row.source)
   assert.equal(child.input_sha256,sha(payload.operations[n]))
   assert.equal(child.output_sha256,sha(answers[n]))
   admitted.add(operationId)
  }
  saved.push(result)
 }
 assert.equal(admitted.size,841)
 const report=dailySummary({results:saved,day,build},ids)
 assert.deepEqual(report,owner)
 assert.deepEqual(report.receipts,coordinator.receipts)
 assert.equal(coordinator.build,build)
 await db.query('COMMIT')
 write('daily-batch',saved)
 const proof={scope:'ISOLATED_POSTGRESQL_LAB',at:new Date().toISOString(),day,build,sourceRows:rows.length,
   executionIds:report.receipts.length,acceptedOperations:admitted.size,uniqueAttempts:rows.reduce((n,r)=>n+r.attempts,0),
   verifiedInputs:admitted.size,verifiedAnswers:admitted.size,synthetic:true,productionRelease:false,
   verifiedDailyBuffer:sha(JSON.stringify(saved)),guardSet:sha(Array.from(admitted).sort())}
 write('daily-readback',proof)
 console.log(JSON.stringify(proof))
}finally{await db.end()}
