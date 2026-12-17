import {test} from 'node:test'
import assert from 'node:assert/strict'
import {loadLocalCapability,DEVELOPMENT_SERVICES} from '../server/services/developmentServices.ts'
import {fixture} from './sectors/index.mjs'

const host={actorId:7,tenantId:'lab-a',permissions:DEVELOPMENT_SERVICES.map(x=>x.id)}
test('every inventory entry is callable internally, denied without grants, denied across tenants',async()=>{
 assert.equal(host.permissions.length,33)
 assert.equal(new Set(host.permissions).size,33)
 for(const id of host.permissions){
  const fn=await loadLocalCapability(id)
  assert.equal(typeof fn,'function')
  await assert.rejects(fn({...host,permissions:[]},{}),/FORBIDDEN/)
  await assert.rejects(fn(host,{tenant_id:'foreign'}),/TENANT_MISMATCH/)
  await assert.rejects(fn(host,{externalCostHalalas:1}),/BUDGET/)
 }
 await assert.rejects(loadLocalCapability('capability-33'),/UNKNOWN_INTERNAL/)
})
test('registered builders produce exactly the same isolated result',async()=>{
 const v={description:'المستخلصات | رقم العقد:نص | التاريخ:تاريخ | الكمية:عدد | سعر الوحدة:مال | الإجمالي:حاصل(3,4)'}
 const build=await (await loadLocalCapability('capability-22'))(host,v)
 assert.equal(build.receipt.externalCostHalalas,0)
 assert.deepEqual(build,await (await loadLocalCapability('capability-30'))(host,v))
})
test('BIM maps to smart capture, only a reviewed reference can inform progress',async()=>{
 const run=await loadLocalCapability('capability-27')
 for(let i=0;i<29;i++){
  const v=fixture('smart-capture',i)
  const answer=await run(host,v)
  assert.equal(answer.agent_id,'smart-capture')
  assert.equal(answer.result.certified,false)
  assert.equal(answer.result.paymentAuthorized,false)
  v.photo.pixels[0]^=1
  await assert.rejects(run(host,v),/INVALID_RASTER/)
 }
})
test('decision needs a verified source, independent approval, no spending and an audit receipt',async()=>{
 const run=await loadLocalCapability('capability-32')
 const context={...host,verifyDecision:(t,row)=>t==='lab-a'&&row.approval==='checked',auditDecision:r=>r.receipt}
 const event={source:'record',approval:'checked',impact:'preview',costHalalas:0,externalCalls:0}
 assert.match((await run(context,event)).receipt,/^[a-f0-9]{64}$/)
 await assert.rejects(run(context,{...event,costHalalas:1}),/BUDGET/)
 await assert.rejects(run(context,{...event,approval:'self'}),/UNVERIFIED/)
 await assert.rejects(run({...context,auditDecision:()=>null},event),/UNRECORDED/)
})
test('private draft preview uses the authorized action identifier',async()=>{
 const run=await loadLocalCapability('capability-04')
 const business={runLocal:()=>({actionId:'example'}),detail:({actionId})=>{
  assert.equal(actionId,'example')
  return {action_mode:'PREPARE',status:'PREPARED_INTERNAL',result_snapshot:{localOnly:true,dispatched:false,artifacts:[{title:'A',body:'<B>',reviewStatus:'DRAFT_REQUIRES_REVIEW'}]}}
 }}
 const r=await run({...host,business},{})
 assert.equal(r.id,'example')
 assert.match(r.html,/&lt;B&gt;/)
})
