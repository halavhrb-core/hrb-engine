import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import {dailySummary, finalReceipt, validSummary} from './receipt.mjs'

const root=new URL('../../',import.meta.url)
const src=file=>readFileSync(new URL(file,root),'utf8')
const [flow,,daily]=JSON.parse(src('integrations/n8n/workflows/hrb-private-agents-and-runtime.json'))
const registry=JSON.parse(src('config/source-bound-agents.json')).agents
const ids=registry.map(a=>a.id)
const node=(f,n)=>f.nodes.find(x=>x.name===n)
const run=(f,n,rows,prior={})=>Function('$input','$',node(f,n).parameters.jsCode)(
 {all:()=>rows.map(json=>({json}))}, name=>({all:()=>prior[name]}))
const route='Governed route 29 agents'
const verify='Verify request and execution receipts'
const batch=ids.map((agent_id,i)=>({request_id:'unit-'+i,agent_id,task:'اختبار محلي',operations:Array.from({length:29},(_,j)=>({slot:j}))}))
const proof=(row,i)=>{
 const {request_id,agent_id}=row,execution_id='test-run-'+i
 const children=row.operations.map(({slot})=>({agent_id,status:'SUCCEEDED',operation_id:i+'-'+slot,input_sha256:'e'.repeat(64),output_sha256:'b'.repeat(64)}))
 return {request_id,agent_id,execution_id,status:'SUCCEEDED',answer:'fixture only',receipt:{final:true,execution_id,request_id,children}}
}
const body={day:'2026-12-17',build:'b'.repeat(64),results:batch.map(proof)}
test('inactive export, owner-only workflow, authenticated local HTTP, no repeats',()=>{
 for(const f of [flow,daily]){
  assert.equal(f.active,false)
  assert.equal(f.settings.callerPolicy,'workflowsFromSameOwner')
  for(const n of f.nodes) {
   assert(!n.retryOnFail)
   if(n.type.endsWith('httpRequest')){
    assert.match(n.parameters.url,/^http:\/\/127\.0\.0\.1:18122\/v1\/(batch|daily)$/)
    assert.equal(n.parameters.options.redirect.redirect.followRedirects,false)
    assert.equal(n.parameters.genericAuthType,'httpHeaderAuth')
   }
   if(n.type.endsWith('webhook'))assert.equal(n.parameters.authentication,'headerAuth')
   if(n.type.endsWith('code'))assert(!n.parameters.jsCode.includes('$input.first('))
  }
 }
 assert.equal(node(flow,'Authenticated HRB request').parameters.responseData,'allEntries')
 assert.equal(daily.settings.timezone,'Asia/Riyadh')
 assert.deepEqual(daily.nodes.filter(n=>n.type.endsWith('scheduleTrigger')).flatMap(n=>n.parameters.rule.interval),
 [{field:'days',daysInterval:1,triggerAtHour:9,triggerAtMinute:0}])
 assert.equal(ids.length,29)
 const snapshot=registry.map(({id,name_ar,domain,parent_agent=null,tenant_only=false,keywords,source_tags})=>({id,name_ar,domain,parent_agent,tenant_only,keywords,source_tags}))
 assert.deepEqual(run(flow,'Safe local catalog',[{}])[0].json.agents,snapshot)
 assert(node(flow,route).parameters.jsCode.includes(JSON.stringify(snapshot)))
})
test('29 input items including 841 operations packaged without dropped ids, reversed receipts restored',()=>{
 const ordered=run(flow,route,batch)
 const fromHook=run(flow,route,[{body:{requests:batch},headers:{irrelevant:'NOT_PROPAGATED'}}])
 assert.deepEqual(ordered,fromHook)
 assert.deepEqual(ordered.map(i=>i.json.agent_id),ids)
 assert.equal(ordered.length,29)
 assert.equal(ordered.flatMap(i=>i.json.operations).length,841)
 assert(!JSON.stringify(ordered).includes('NOT_PROPAGATED'))
 const [{json:{requests}}]=run(flow,'Collect authorized requests',ordered.map(i=>i.json))
 assert.deepEqual(requests.map(i=>i.request_id),batch.map(i=>i.request_id))
 const verified=run(flow,verify,[{results:[...body.results].reverse()}],{[route]:ordered})
 assert.deepEqual(verified.map(v=>v.json),body.results)
})
test('missing id, duplicate id, extra task, sensitive input, unknown identity, business write all blocked',()=>{
 for(const bad of [[{}],[batch[0],batch[0]],[...batch,batch[0]],[{...batch[0],task:'password'}],[{...batch[0],agent_id:'fake'}],[{...batch[0],operation_class:'EXECUTION'}],[{...batch[0],operations:[{}]}]])
   assert.throws(()=>run(flow,route,bad))
})
test('reject duplicate, missing or mismatched agent receipts before successful delivery',()=>{
 const prior={[route]:run(flow,route,batch)}
 for(const mutate of [a=>a.pop(),a=>a[0]=a[1],a=>a[0].agent_id=a[1].agent_id,a=>a[0].receipt.children.pop(),a=>a[0].receipt.request_id='different',a=>a[0].receipt.final=false]){
  const results=structuredClone(body.results)
  mutate(results)
  assert.throws(()=>run(flow,verify,[{results}],prior))
  assert.throws(()=>dailySummary({...body,results},ids))
 }
})
test('daily receipt discloses only counts, identifiers and hashes',()=>{
 const [out]=run(daily,'Verify 841 operation receipts',[body])
 assert.equal(out.json.operations,841)
 assert(validSummary(out.json,body.day))
 assert(!JSON.stringify(out).includes('fixture only'))
 assert(!validSummary(out.json,'2026-12-18'))
})
test('actual owner bridge dispatch refuses ambiguous success and concurrent re-dispatch',async()=>{
 const raw=src('server/routers/ownerExecutionBridge.ts')
 const code=stripTypeScriptTypes(raw.slice(raw.indexOf('async function dispatchRequest'),raw.indexOf('export const ownerExecutionBridgeRouter')))
 const dispatch=Function('process','requireDb','sql','fetch','loadRequest','assertExternalTextAllowed','finalReceipt',code+';return dispatchRequest')
 const env={HRB_LOCAL_TENANT:'demo',HRB_OWNER_EXECUTION_N8N_URL:'http://127.0.0.1:5678/webhook/hrb-autonomy',HRB_OWNER_EXECUTION_N8N_TOKEN:'unit',HRB_OWNER_EXECUTION_ENABLED:'true'}
 const expected=body.results[0]
 const row={request_id:expected.request_id,tenant_id:'demo',attempt_count:0,operation_class:'READ_ONLY',task_text:'اختبار محلي'}
 const cases=[
 ['ok',expected,'SUCCEEDED'],['allEntries',[expected],'SUCCEEDED'],
 ['empty',{},'FAILED'],['html','<html>','FAILED'],['accepted',{status:'QUEUED'},'FAILED'],
 ['no_run',{...expected,execution_id:undefined},'FAILED'],['missing',{...expected,receipt:undefined},'FAILED'],
 ['wrong',{...expected,request_id:'other'},'FAILED'],['not_final',{...expected,receipt:{...expected.receipt,final:false}},'FAILED'],
 ['refusal',{...expected,answer_status:'REFUSED_NO_VERIFIED_SOURCE'},'FAILED'],
 ['route',{...expected,status:'ROUTED_REQUIRES_SOURCE_GATE'},'FAILED'],['replay',expected,'RUNNING']]
 for(const [name,payload,want] of cases){
  let state='RUNNING',calls=0
  const db={async execute({query,values}){
   if(query.includes('RETURNING request_id'))return {rows:name==='replay'?[]:[{}]}
   state=query.includes("SET status = 'FAILED'")?'FAILED':values[0]
  }}
  const action=dispatch({env},async()=>db,(s,...values)=>({query:s.join(' '),values}),async(_,o)=>{
    calls++;assert.equal(o.redirect,'error')
    return typeof payload==='string'?new Response(payload):Response.json(payload)
  },async()=>state,()=>{},finalReceipt)
  assert.equal(await action(row,1),want,name)
  assert.equal(calls,name==='replay'?0:1)
 }
})
test('explicit tenant assertions reach the local source gate or fail on conflict',()=>{
 const sample={...batch[0],tenantId:'other'}
 assert.equal(run(flow,route,[sample])[0].json.tenant_id,'other')
 assert.throws(()=>run(flow,route,[{...sample,tenant_ref:'lab-a'}]),/INVALID_SCOPE/)
})
