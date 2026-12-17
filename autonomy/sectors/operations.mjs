import { check, day, digest, integer, rows, sha, text, uint } from './primitives.mjs'

export function releaseCheck(x) {
  const expected=text(x.source)
  check(/^[a-f0-9]{40}$/.test(expected),'BAD_RELEASE_SHA')
  const failures=rows(x.services).filter(s=>s.http!==200||s.healthy!==true).map(s=>s.id)
  const aligned=expected===x.build && expected===x.server
  const restored=x.backup.rehearsed===true && digest(x.backup.hash)===x.backup.restoredHash
  return {source:expected,aligned,failures,restored,action:aligned&&!failures.length?'HEALTHY':restored?'ROLLBACK_REVIEW':'HOLD',
    repairReceipt:x.repair?digest(x.repair):null,productionChange:false}
}

export function syncReceipt(x) {
  check(Array.isArray(x.grants) && x.grants.includes('sync:read') && x.grants.includes('sync:record'),'SCOPE_REQUIRED')
  const seen=new Map(),accepted=[],retry=[],duplicates=[]
  for(const event of x.events) {
    const id=text(event.id),hash=sha(event.payload)
    if(seen.has(id)) {
      check(seen.get(id)===hash,'REPLAY_CONFLICT')
      duplicates.push(id)
      continue
    }
    if(!event.ack){retry.push(id);continue}
    check(event.ack.id===id && event.ack.sha256===hash && event.ack.status==='RECEIVED','ACK_MISMATCH')
    seen.set(id,hash)
    accepted.push({id,hash})
  }
  return {accepted,retry:retry.filter(id=>!seen.has(id)),duplicates}
}
export function onboarding(x) {
  check(x.active===true && x.membership.active===true && x.membership.tenantId===x.tenantId &&
    x.membership.branch===text(x.branch) && x.membership.userId===text(x.userId),'NO_MEMBERSHIP')
  check([x.package.activities,x.package.permissions,x.membership.permissions].every(Array.isArray) && x.package.activities.includes(text(x.activity)) && x.package.permissions.includes(text(x.operation)) &&
    x.membership.permissions.includes(x.operation),'DENIED')
  const items=rows(x.documents,'id',0)
  check(x.operation==='inventory.list','UNSUPPORTED_FIRST_OPERATION')
  return {member:x.userId,branch:x.branch,operation:x.operation,
    inventory:items.filter(r=>r.branch===x.branch).map(r=>({item:r.id,stock:uint(r.stock)}))}
}
export function tenantLookup(x) {
  check(x.membership.tenantId===x.tenantId && x.membership.userId===text(x.userId) && x.membership.active===true,'NO_MEMBERSHIP')
  const r=x.record
  check(r.tenantId===x.tenantId && r.classification==='TENANT_APPROVED_SOURCE' && Array.isArray(x.membership.read) && x.membership.read.includes(text(r.id)) &&
    r.status==='VERIFIED' && r.currentVersion===uint(r.version,1) && day(r.validUntil)>=day(x.asOf) &&
    sha(text(r.content))===digest(r.sha256),'UNVERIFIED_SOURCE')
  const lines=r.content.split('\n').filter(l=>l.toLowerCase().includes(text(x.question).toLowerCase()))
  check(lines.length,'NO_MATCH')
  return {source:r.id,version:r.version,sha256:r.sha256,lines}
}
export function dashboard(x) {
  const start=day(x.from),end=day(x.to)
  check(start<=end,'BAD_PERIOD')
  const indicators=rows(x.indicators)
  return indicators.map(r=>{
    check(/^\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(r.route),'UNSAFE_ROUTE')
    const selected=rows(r.records).filter(v=>day(v.date)>=start && day(v.date)<=end)
    check(selected.length,'NO_PERIOD_EVIDENCE')
    return {id:r.id,definition:text(r.definition),route:r.route,source:text(r.source),period:[x.from,x.to],
      value:selected.reduce((s,v)=>integer(s+integer(v.value)),0),records:selected.map(v=>v.id),snapshot:sha(selected)}
  })
}
export function dialogReceipt(x) {
  const {request,receipt}=x
  check(text(request.id)===receipt.request_id && text(receipt.execution_id) &&
    receipt.status==='SUCCEEDED' && receipt.final===true && receipt.external_calls===0 &&
    receipt.session===text(request.session) && receipt.answer_sha256===sha(text(receipt.answer)),'NO_LOCAL_RECEIPT')
  const history=rows(x.messages,'id',0)
  check(history.every(m=>m.session===request.session && m.id!==request.id && m.id!==receipt.execution_id) &&
    request.id!==receipt.execution_id,'SESSION_CONFLICT')
  return {messages:[...history,{id:request.id,session:request.session,role:'user',content:text(request.message)},
    {id:receipt.execution_id,session:request.session,role:'assistant',content:receipt.answer}],evidence:sha(receipt)}
}
export function review(x) {
  check(text(x.author)!==text(x.reviewer),'SELF_REVIEW')
  const reasons=[]
  if(!uint(x.passed)||uint(x.failed)||uint(x.skipped)) reasons.push('TESTS')
  if(x.isolation!==true) reasons.push('ISOLATION')
  if(uint(x.cost)!==0||uint(x.externalCalls)!==0) reasons.push('EXTERNAL')
  if(digest(x.artifact)!==digest(x.testedArtifact)) reasons.push('DIFFERENT_ARTIFACT')
  return {artifact:x.artifact,reviewer:x.reviewer,decision:reasons.length?'REJECT':'ELIGIBLE_FOR_REVIEW',reasons,approved:false}
}
export function planProjects(x) {
  const waiting=new Map(rows(x.tasks).map(t=>[t.id,t])),done=new Map(),until=new Map(),schedule=[]
  for (const t of waiting.values()) {
    check(t.agent!=='coordinator' && x.specialists.includes(text(t.agent)) && text(t.resource),'BAD_ASSIGNMENT')
    check(Array.isArray(t.requires) && t.requires.every(id=>waiting.has(id)),'UNKNOWN_DEPENDENCY')
    uint(t.duration,1);uint(t.priority)
  }
  while(waiting.size) {
    const ordered=[...waiting.values()].filter(t=>t.requires.every(id=>done.has(id))).map(t=>({
      task:t,start:Math.max(0,until.get('agent:'+t.agent)??0,until.get('res:'+t.resource)??0,...t.requires.map(id=>done.get(id)))
    })).sort((a,b)=>a.start-b.start||a.task.priority-b.task.priority||a.task.id.localeCompare(b.task.id))
    check(ordered.length,'DEPENDENCY_CYCLE')
    const {task:t,start}=ordered[0],end=integer(start+t.duration)
    done.set(t.id,end)
    until.set('res:'+t.resource,end)
    until.set('agent:'+t.agent,end)
    waiting.delete(t.id)
    schedule.push({id:t.id,agent:t.agent,resource:t.resource,start,end})
  }
  return {project:text(x.project),schedule,duration:Math.max(...done.values()),approvalRequired:true,dispatched:false}
}
