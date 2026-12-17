// Internal service dispatch. Never deserialize the host from a request.
// Server-side principals, tRPC callers and storage adapters come from the host.
import {execute} from './sectors/index.mjs'
import {check,sha,scope} from './sectors/primitives.mjs'
import {compileApp} from './builders/generate.mjs'
import {createAdvisor} from './builders/contracts/advisor.mjs'
import {preview} from './builders/contracts/preview.mjs'
import {projectCash,openRegister} from './builders/finance/local-finance.mjs'
import {localMedia} from './builders/media/render.mjs'
import {handlers} from './documents/index.mjs'
import {publisher} from './publish/index.mjs'
import {executeBusiness,capabilities} from './business/index.mjs'
import {forecast,applyEvent} from './maintenance/index.mjs'
import {propose} from './approvals/approve.mjs'

const service=n=>'capability-'+String(n).padStart(2,'0')
const routes=new Map()
const to=(ids,fn)=>ids.forEach(n=>routes.set(service(n),fn))
const principal=h=>({tenant:h.tenantId,user:String(h.actorId),grants:h.grants,approvedSources:h.approvedSources})
const documents=h=>handlers(h.pool,{tenantId:h.tenantId,actor:String(h.actorId),permissions:h.grants,getKey:h.getKey})
routes.set('preventive-maintenance',(h,v)=>applyEvent(h.pool,h,v))
to([1,2,3],(h,v,n)=>{
  const advisor=createAdvisor({authorize:h.authorize,audit:h.audit})
  const request={...v,tenant:h.tenantId}
  return n===3?advisor.startup(h.bearer,request):advisor.ask(h.bearer,request)
})
to([4],async(h,v)=>{
  const draft=await h.business.runLocal(v)
  const row=await h.business.detail({actionId:draft.actionId})
  return {id:draft.actionId,html:preview(row)}
})
to([5,6,7,10],(h,v,n)=>publisher(h.pool,{tenant:h.tenantId,actor:String(h.actorId),role:h.role})
  .draft({...v,channel:{5:'work',6:'email',7:'post',10:'site'}[n]}))
to([8,9],(h,v,n)=>{
  check(n===8?v.spec.frames===1:v.spec.frames>1,'MEDIA_TYPE')
  return localMedia(h.mediaRoot).render(principal(h),v.spec,v.pixels)
})
for(const key of capabilities)routes.set(key,(h,v)=>executeBusiness(h.pool,h,{...v,capability:key}))
to([15],(h,v)=>documents(h).capture(v.sourceId,v.bytes))
to([16],(h,v)=>projectCash(principal(h),v))
to([17,25],(h,v,n)=>{
  check((n===17?['match','reverse']:['add','depreciate','dispose']).includes(v.kind),'WRONG_REGISTER')
  return openRegister(h.pool).submit(principal(h),v)
})
to([18,19,21,28],(h,v,n)=>propose(h.pool,h.tenantId,{...v,capability:n}))
to([22,30],(h,v)=>compileApp(v.description,{tenant:h.tenantId,author:String(h.actorId),budgetHalalas:0}))
to([23],(h,v)=>forecast(v.history,{...v.policy,tenantId:h.tenantId}))
to([24],(h,v)=>documents(h).telemetry(v.bytes,v.mac))
to([26],(h,v)=>localMedia(h.mediaRoot).search(principal(h),v.key,v.thresholds))
to([27],(h,v)=>execute('smart-capture',v,{tenantId:h.tenantId}))
to([29],(h,v)=>h.sourceAgent.ask({question:v.question,agentId:v.agentId}))
to([32],async(h,v)=>{
  scope(v,h.tenantId)
  check(Number.isSafeInteger(v.costHalalas)&&v.costHalalas===0&&v.externalCalls===0,'BUDGET')
  check(typeof v.source==='string'&&v.source.trim()&&typeof v.approval==='string'&&v.approval.trim()&&
    typeof v.impact==='string'&&v.impact.trim()&&await h.verifyDecision(h.tenantId,v)===true,'UNVERIFIED_DECISION')
  const row={tenant:h.tenantId,actor:String(h.actorId),source:v.source,approval:v.approval,impact:v.impact,costHalalas:0,externalCalls:0}
  const receipt=sha(row)
  check(await h.auditDecision({...row,receipt})===receipt,'UNRECORDED_DECISION')
  return {receipt,...row}
})
export function resolveLocal(id){
  const fn=routes.get(id)
  check(fn,'UNKNOWN_INTERNAL_SERVICE')
  return async (host,input)=>{
    check(typeof host?.tenantId==='string'&&/^[a-zA-Z0-9_.:-]{1,150}$/.test(host.tenantId)&&
      !['1','default'].includes(host.tenantId)&&host.actorId&&Array.isArray(host.permissions)&&
      host.permissions.includes(id),'FORBIDDEN')
    check(input&&Object.getPrototypeOf(input)===Object.prototype,'INVALID_REQUEST')
    for(const key of Object.keys(input)){
      if(/^tenant(_?id|_?ref)?$/i.test(key))check(input[key]===host.tenantId,'TENANT_MISMATCH')
    }
    if(Object.hasOwn(input,'externalCostHalalas'))check(input.externalCostHalalas===0,'BUDGET')
    return fn(host,input,Number(id.slice(-2)))
  }
}
