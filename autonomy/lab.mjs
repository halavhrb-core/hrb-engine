import pg from 'pg'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { build,today,runner } from './run.mjs'
import { fixture,knowledge,execute } from './sectors/index.mjs'
import { sha } from './sectors/primitives.mjs'
import { validSummary } from './transport/receipt.mjs'

const db=new URL(process.env.DATABASE_URL)
assert.equal(db.hostname,'127.0.0.1')
assert(db.pathname.endsWith('_test'))
const pool=new pg.Pool({connectionString:db.href,max:14})
const day=today(),tenant='lab-a'
const requests=Object.entries(knowledge).map(([agent_id,{operation}])=>({
  agent_id,request_id:'lab-'+agent_id,task:operation,tenant_id:tenant,operation_class:'READ_ONLY',
  operations:Array.from({length:29},(_,i)=>fixture(agent_id,i))
}))
try{
 const client=await pool.connect()
 try{
  await client.query('BEGIN')
  await client.query("select set_config('hrb.local_tenant','lab-a',true)")
  for(const {agent_id,operations} of requests){
   const payload=JSON.stringify(operations)
   await client.query("INSERT INTO hrb_local.approved(tenant,day,agent,payload,digest,reviewer,expires,synthetic) VALUES ('lab-a',$1,$2,$3,$4,'lab-only',now()+interval '1 day',true)",[day,agent_id,payload,sha(payload)])
  }
  await client.query('COMMIT')
 }finally{client.release()}
 if(process.argv[2]==='--seed-only'){
  writeFileSync(process.argv[3],JSON.stringify(requests),{mode:0o600})
  console.log('seed',requests.length,build)
 }else{
  const worker=runner(pool,tenant,{lab:true})
  await assert.rejects(runner(pool,'lab-b').run(null,true),/MISSING_APPROVED_INPUT/)
  await assert.rejects(runner(pool,tenant).run(null,true),/MISSING_APPROVED_INPUT/)
  await assert.rejects(worker.enqueue([{...requests[0],tenant_id:'lab-b'}]),/TENANT_MISMATCH/)
  const tampered=structuredClone(requests[0])
  tampered.operations[4].unapproved=true
  await assert.rejects(worker.enqueue([tampered]),/SOURCE_MISMATCH/)
  await worker.enqueue(null,true)
  const restart=runner(pool,tenant,{lab:true})
  const recovered=await restart.resume()
  assert.equal(recovered.filter(x=>x.value?.status==='SUCCEEDED').length,29,JSON.stringify(recovered.filter(x=>x.value?.status!=='SUCCEEDED').slice(0,2)))
  const report=await restart.run(null,true)
  assert(validSummary(report.summary,day))
  for(const item of report.results){
   assert.equal(item.replayed,true)
   const answers=JSON.parse(item.answer)
   assert.equal(answers.length,29)
   for(const [i,c] of item.receipt.children.entries()){
    const raw=fixture(item.agent_id,i)
    const x=execute(item.agent_id,raw,{tenantId:tenant})
    assert.deepEqual(answers[i],x.result)
    assert.equal(c.input_sha256,x.input_sha256)
    assert.equal(c.output_sha256,sha(answers[i]))
    assert.throws(()=>execute(item.agent_id,raw,{tenantId:'lab-b'}),/TENANT_MISMATCH/)
   }
  }
  const concurrency=await Promise.all(Array.from({length:12},()=>worker.run([requests[0]])))
  assert.equal(new Set(concurrency.map(x=>x.results[0].execution_id)).size,1)
  assert.equal(concurrency.filter(x=>!x.results[0].replayed).length,1)
  await assert.rejects(worker.enqueue([{...requests[0],task:'reused'}]),/IDEMPOTENCY_CONFLICT/)
  const {rows:[counts]}=await pool.query("SELECT (SELECT count(*)::int FROM hrb_local.daily) AS days,count(*)::int AS jobs,sum(attempts)::int AS executions FROM hrb_local.requests")
  assert.deepEqual(counts,{days:1,jobs:30,executions:30})
  const evidence={...report.summary,mode:report.mode,recovered:recovered.length,replayed_without_reexecution:29,foreign_scope_rejected:841,parallel_submissions:12,parallel_accepted:1,output_hashes_checked:841,failed:0,skipped:0}
  if(process.argv[2]){
   writeFileSync(process.argv[2],JSON.stringify(evidence,null,2)+'\n')
   writeFileSync(process.argv[3],JSON.stringify(report)+'\n')
  }
  console.log(JSON.stringify({...evidence,receipts:undefined}))
 }
}finally{await pool.end()}
