import fs from 'node:fs'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {finalReceipt,validSummary} from '../transport/receipt.mjs'
const e=process.env
const {agents}=JSON.parse(fs.readFileSync('config/source-bound-agents.json'))
const get=async(suffix,token,body={})=>fetch('http://127.0.0.1:15788/webhook/hrb-autonomy'+suffix,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify(body),signal:AbortSignal.timeout(95000)})
const results={mode:e.HRB_FIXTURE==='true'?'fixture':'executor',workflow_sha256:createHash('sha256').update(fs.readFileSync(e.WF)).digest('hex')}
results.rejected=(await get('-daily','invalid')).status
assert([401,403].includes(results.rejected),String(results.rejected))
const daily=await get('-daily',e.HRB_DAILY_N8N_TOKEN)
console.log('daily HTTP',daily.status)
const body=await daily.json()
assert(validSummary(body,new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date())), JSON.stringify(Object.keys(body)))
results.summary=body
if(e.HRB_FIXTURE==='true'||e.HRB_TEST_BATCH){
 const requests=e.HRB_TEST_BATCH?JSON.parse(fs.readFileSync(e.HRB_TEST_BATCH)):agents.map(({id:agent_id},i)=>({agent_id,request_id:'unit-'+i,task:'دفعة تحقق',operations:Array.from({length:29},(_,j)=>({slot:j}))}))
 const r=await get('',e.HRB_OWNER_EXECUTION_N8N_TOKEN,{requests})
 console.log('batch HTTP',r.status)
 const verified=await r.json()
 assert(Array.isArray(verified)&&verified.length===29)
 assert(verified.every((v,i)=>finalReceipt(v,requests[i].request_id,requests[i].agent_id,29)))
 results.batch=verified.length
 fs.writeFileSync(e.HRB_PROOF_DIR+'/n8n-batch.json',JSON.stringify(verified))
 const retry=await (await get('',e.HRB_OWNER_EXECUTION_N8N_TOKEN,{requests})).json()
 assert.equal(retry.length,29)
 for(const [i,x] of retry.entries()){
   assert(x.replayed===true)
   assert.deepEqual(x.receipt,verified[i].receipt)
   assert.equal(x.answer,verified[i].answer)
 }
 const second=await (await get('-daily',e.HRB_DAILY_N8N_TOKEN)).json()
 assert.deepEqual(second,body)
 results.replays=29
 results.operations=new Set(verified.flatMap(v=>v.receipt.children.map(c=>c.operation_id))).size
 assert.equal(results.operations,841)
 for(const [i,v] of verified.entries()){
  assert.equal(v.receipt.build,body.build)
  const answers=JSON.parse(v.answer)
  assert.equal(answers.length,29)
  for(const [j,c] of v.receipt.children.entries()){
   assert.equal(c.input_sha256,createHash('sha256').update(JSON.stringify(requests[i].operations[j])).digest('hex'))
   assert.equal(c.output_sha256,createHash('sha256').update(JSON.stringify(answers[j])).digest('hex'))
  }
 }
 results.verify_output_sha256=841
 const one={...requests[0],request_id:'concurrent-n8n'}
 const copies=await Promise.all(Array.from({length:12},async()=>{
  const resp=await get('',e.HRB_OWNER_EXECUTION_N8N_TOKEN,{requests:[one]})
  assert.equal(resp.status,200)
  const [value]=await resp.json()
  assert(finalReceipt(value,one.request_id,one.agent_id,29))
  return value
 }))
 assert.equal(new Set(copies.map(x=>x.execution_id)).size,1)
 assert.equal(copies.filter(x=>!x.replayed).length,1)
 results.concurrency={sent:12,accepted:1,duplicates:11}
 results.missing=0
 results.duplicate_executions=0
}
fs.writeFileSync(e.HRB_PROOF_DIR+'/n8n-'+results.mode+'.json',JSON.stringify(results,null,2))
console.log(JSON.stringify({...results,summary:{day:body.day,build:body.build,count:body.count,operations:body.operations}}))
