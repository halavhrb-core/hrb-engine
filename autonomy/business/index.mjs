import {createHash} from 'node:crypto'
import {check,scope,uint} from '../sectors/primitives.mjs'
import {embed, relevant, deniedText, rejectAmbiguity, digest} from '../../server/_core/localSearch.mjs'

const valid=x=>typeof x==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,63}$/.test(x)
const fields=(o,keys)=>check(o&&Object.getPrototypeOf(o)===Object.prototype&&
  Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k)),'INVALID_FIELDS')
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?
  Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x
export const hash=x=>createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex')

async function approved(d,id,tag){
  check(valid(id),'BAD_SOURCE')
  const [r]=await d.rows(`
   SELECT s.version,s.body,s.sha256 FROM hrb_search_text s
   JOIN source_registry r ON r.tenant_id=s.tenant_id AND r.source_id=s.source_id AND r.current_version=s.version
   JOIN source_versions v ON v.tenant_id=s.tenant_id AND v.source_id=s.source_id AND v.version=s.version AND v.sha256=s.sha256
   WHERE s.tenant_id=$1 AND s.source_id=$2 AND r.status='VERIFIED' AND v.status='VERIFIED' AND v.verified_by IS NOT NULL
     AND r.tags::jsonb ? $3 AND s.authority='TENANT_APPROVED_SOURCE' AND r.classification='TENANT_APPROVED_SOURCE'
     AND (r.expires_at IS NULL OR r.expires_at>extract(epoch FROM clock_timestamp())*1000)
     AND (SELECT count(DISTINCT gate_id)=5 AND bool_and(status='PASS') FROM source_gate_results
          WHERE tenant_id=$1 AND source_id=$2 AND version=s.version AND gate_id IN
          ('G1_INGESTION','G2_FRESHNESS','G3_AUTHORITY','G4_CONSISTENCY','G5_PURPOSE_FIT'))
   FOR SHARE OF r,v`,[d.tenant,id,tag])
  check(r&&digest(r.body)===r.sha256&&!deniedText(r.body),'UNVERIFIED_SOURCE')
  const value=JSON.parse(r.body)
  scope(value,d.tenant)
  return {value,ref:{id,version:r.version,sha256:r.sha256}}
}

async function leads(d,action,p){
  check(valid(p.lead),'BAD_LEAD')
  const prior=await d.get('opportunity',p.lead)
  if(action==='qualify'){
    fields(p,['lead','source'])
    check(!prior,'LEAD_EXISTS')
    const {value:v,ref}=await approved(d,p.source,'lead')
    fields(v,['lead','need','budget','authority','timeline'])
    check(v.lead===p.lead,'WRONG_LEAD')
    const breakdown=Object.entries({need:40,budget:25,authority:20,timeline:15}).map(([key,weight])=>{
      check(typeof v[key]==='boolean','INVALID_EVIDENCE')
      return {key,weight,documented:v[key],points:v[key]?weight:0}
    })
    const score=breakdown.reduce((sum,x)=>sum+x.points,0)
    return d.put('opportunity',p.lead,{lead:p.lead,ref,breakdown,score,stage:v.need&&score>=65?'QUALIFIED':'FOLLOW_UP'})
  }
  fields(p,['lead'])
  check(action==='convert'&&prior?.stage==='QUALIFIED','NOT_QUALIFIED')
  const {ref}=await approved(d,prior.ref.id,'lead')
  check(ref.sha256===prior.ref.sha256&&ref.version===prior.ref.version,'SOURCE_CHANGED')
  // A prospect reference is an internal identifier, never a guessed customer identity.
  const [customer]=await d.rows("INSERT INTO customers(tenant_id,name,type) VALUES($1,$2,'company') RETURNING id",[d.tenant,p.lead])
  return d.put('opportunity',p.lead,{...prior,stage:'CONVERTED',customerId:customer.id})
}

async function sale(d,action,p){
  fields(p,['order','customerId','lines'])
  check(action==='draft'&&valid(p.order)&&Array.isArray(p.lines)&&p.lines.length>0&&p.lines.length<=100,'INVALID_ORDER')
  check(!(await d.get('order',p.order)),'ORDER_EXISTS')
  check((await d.rows("SELECT 1 FROM customers WHERE tenant_id=$1 AND id=$2 AND status='active' FOR SHARE",
    [d.tenant,uint(p.customerId,1)])).length,'UNKNOWN_CUSTOMER')
  const lines=[],seen=new Set()
  let subtotal=0,tax=0
  for(const l of [...p.lines].sort((a,b)=>a.itemId-b.itemId)){
    fields(l,['itemId','quantity','unitHalalas'])
    const qty=uint(l.quantity,1),item=uint(l.itemId,1)
    check(qty<=1000000&&!seen.has(item),'INVALID_LINE')
    seen.add(item)
    const [v]=await d.rows(`SELECT name,(sell_price*100)::bigint price,(vat_rate*100)::int rate,quantity
      FROM inventory_items WHERE tenant_id=$1 AND id=$2 AND is_active FOR UPDATE`,[d.tenant,item])
    check(v&&Number(v.price)===uint(l.unitHalalas,1),'PRICE_MISMATCH')
    const [reserved]=await d.rows(`SELECT COALESCE(sum(l.quantity),0) qty FROM sales_order_lines l
      JOIN sales_orders o ON o.id=l.sales_order_id AND o.tenant_id=l.tenant_id
      WHERE l.tenant_id=$1 AND l.item_id=$2 AND o.status IN ('draft','confirmed')`,[d.tenant,item])
    check(Number(v.quantity)-Number(reserved.qty)>=qty,'NO_STOCK')
    const net=uint(qty*l.unitHalalas,1)
    check(v.rate>=0&&v.rate<=10000,'BAD_VAT')
    const vat=Number((BigInt(net)*BigInt(v.rate)+5000n)/10000n)
    subtotal=uint(subtotal+net)
    tax=uint(tax+vat)
    lines.push({item,qty,net,vat,unit:l.unitHalalas,rate:v.rate,name:v.name.slice(0,255)})
  }
  const total=uint(subtotal+tax)
  const [o]=await d.rows(`INSERT INTO sales_orders(tenant_id,sale_number,customer_id,sector,channel,status,
     subtotal,tax_total,grand_total,external_reference,created_by)
     VALUES($1,$2,$3,'inventory','online','draft',$4::numeric/100,$5::numeric/100,$6::numeric/100,$7,$8) RETURNING id`,
    [d.tenant,'LOCAL-'+hash(p.order).slice(0,32),p.customerId,subtotal,tax,total,p.order,d.actor])
  for(const line of lines)await d.rows(`INSERT INTO sales_order_lines(tenant_id,sales_order_id,item_id,description,
    quantity,unit_price,vat_rate,line_total) VALUES($1,$2,$3,$4,$5,$6::numeric/100,$7::numeric/100,$8::numeric/100)`,
    [d.tenant,o.id,line.item,line.name,line.qty,line.unit,line.rate,line.net+line.vat])
  return d.put('order',p.order,{saleId:o.id,stage:'DRAFT',order:p.order,subtotal,tax,total,currency:'SAR_HALALAS',posted:false})
}

const routing={INCIDENT:'operations',INTEGRATION:'connectors',USAGE:'support',FEATURE_REQUEST:'product'}
const slaMinutes={CRITICAL:15,HIGH:60,NORMAL:240}
async function route(d,action,p){
  if(action==='sweep'){
    fields(p,[])
    const updated=await d.rows(`UPDATE hrb_local.business_records b SET changed=clock_timestamp(),
      data=b.data||jsonb_build_object('level',2,'queue','supervisor','escalatedAt',clock_timestamp())
      FROM support_cases c WHERE b.tenant=$1 AND b.kind='sla' AND b.data->>'level'='1'
        AND c.tenant_id=b.tenant AND c.case_id=b.key AND c.status NOT IN ('CLOSED','RESOLVED')
        AND (b.data->>'dueAt')::timestamptz<=clock_timestamp() RETURNING b.key,b.data`,[d.tenant])
    return {escalated:updated.length,items:updated}
  }
  fields(p,['caseId'])
  check(action==='route'&&valid(p.caseId),'BAD_CASE')
  const [c]=await d.rows("SELECT * FROM support_cases WHERE tenant_id=$1 AND case_id=$2 AND status='OPEN' FOR UPDATE",[d.tenant,p.caseId])
  check(c&&routing[c.case_type]&&slaMinutes[c.severity],'NOT_OPEN')
  const due=c.created_at.getTime()+slaMinutes[c.severity]*60000
  const overdue=d.now>=due
  await d.rows("UPDATE support_cases SET status='TRIAGED',updated_at=clock_timestamp() WHERE tenant_id=$1 AND case_id=$2",[d.tenant,p.caseId])
  return d.put('sla',p.caseId,{caseId:p.caseId,queue:overdue?'supervisor':routing[c.case_type],initialQueue:routing[c.case_type],
    severity:c.severity,dueAt:new Date(due).toISOString(),level:overdue?2:1})
}

async function support(d,action,p){
  if(action==='metrics'){
    fields(p,[])
    const [totals]=await d.rows(`SELECT count(*)::int AS cases,
      count(*) FILTER(WHERE data->>'state'='RESOLVED')::int AS resolved,
      count(*) FILTER(WHERE data->>'state'='ESCALATED')::int AS escalated,
      count(*) FILTER(WHERE data->>'outcome' IN ('confirmed','incorrect'))::int AS reviewed,
      count(*) FILTER(WHERE data->>'outcome'='incorrect')::int AS errors
      FROM hrb_local.business_records WHERE tenant=$1 AND kind='answer'`,[d.tenant])
    return {...totals,resolutionRate:totals.cases?totals.resolved/totals.cases:null,
      knowledgeErrorRate:totals.reviewed?totals.errors/totals.reviewed:null}
  }
  check(valid(p.caseId),'BAD_CASE')
  const [c]=await d.rows("SELECT * FROM support_cases WHERE tenant_id=$1 AND case_id=$2 AND status NOT IN ('CLOSED','RESOLVED') FOR UPDATE",[d.tenant,p.caseId])
  check(c,'NOT_OPEN')
  const previous=await d.get('answer',p.caseId)
  let entry
  if(action==='answer'){
    fields(p,['caseId'])
    check(!previous,'ALREADY_ANSWERED')
    const query=c.description,vector=embed(query)
    const evidence=vector.length&&!deniedText(query)?await d.rows(
      "SELECT * FROM hrb_search_rank($1,ARRAY['support'],$2::vector,true)",[d.tenant,JSON.stringify(vector)]):[]
    const [hit]=rejectAmbiguity(evidence.filter(r=>r.score>=0.25&&r.body.includes(r.passage)&&relevant(query,r.passage)))
    entry=hit?{state:'AWAITING_CONFIRMATION',excerpt:hit.passage,sourceId:hit.source_id,version:hit.version,sha256:hit.sha256}:
      {state:'ESCALATED',outcome:'no-evidence',queue:'supervisor'}
  }else{
    fields(p,['caseId','outcome'])
    check(action==='confirm'&&['confirmed','incorrect'].includes(p.outcome)&&previous?.state==='AWAITING_CONFIRMATION','INVALID_REVIEW')
    if(p.outcome==='confirmed'){
      const current=await d.rows(`SELECT 1 FROM source_registry r JOIN source_versions v USING(tenant_id,source_id)
        WHERE r.tenant_id=$1 AND r.source_id=$2 AND r.current_version=$3 AND v.version=$3 AND v.sha256=$4
        AND r.status='VERIFIED' AND v.status='VERIFIED' AND (r.expires_at IS NULL OR r.expires_at>$5) FOR SHARE OF r,v`,
        [d.tenant,previous.sourceId,previous.version,previous.sha256,d.now])
      check(current.length===1,'STALE_EVIDENCE')
    }
    entry={...previous,outcome:p.outcome,state:p.outcome==='confirmed'?'RESOLVED':'ESCALATED'}
    if(entry.state==='ESCALATED')entry.queue='supervisor'
  }
  const state=entry.state==='RESOLVED'?'RESOLVED':entry.state==='ESCALATED'?'IN_PROGRESS':'WAITING_CUSTOMER'
  await d.rows(`UPDATE support_cases SET status=$3::varchar,updated_at=clock_timestamp(),resolution_summary=$4,
    closed_at=CASE WHEN $3::varchar='RESOLVED' THEN clock_timestamp() END WHERE tenant_id=$1 AND case_id=$2`,
    [d.tenant,p.caseId,state,state==='RESOLVED'?entry.sourceId+'@'+entry.version:null])
  if(entry.state==='ESCALATED')await d.put('sla',p.caseId,{caseId:p.caseId,level:2,queue:'supervisor',reason:entry.outcome})
  return d.put('answer',p.caseId,{...entry,caseId:p.caseId})
}

const skills=new Set(['sql','spreadsheet','inventory','routing','bookkeeping','payroll','quality','support','programming'])
function rubric(list){
  check(Array.isArray(list)&&list.length>0&&list.length<=skills.size,'INVALID_RUBRIC')
  const unique=new Set()
  for(const row of list){
    fields(row,['skill','weight'])
    check(skills.has(row.skill)&&!unique.has(row.skill),'SKILL_NOT_ALLOWED')
    unique.add(row.skill);uint(row.weight,1)
  }
  check(list.reduce((a,b)=>a+b.weight,0)===100,'INVALID_WEIGHTS')
}
async function competency(d,action,p){
  check(valid(p.job),'BAD_JOB')
  const job=await d.get('rubric',p.job)
  if(action==='publishRubric'){
    fields(p,['job','criteria']);check(!job,'RUBRIC_EXISTS');rubric(p.criteria)
    return d.put('rubric',p.job,{job:p.job,criteria:p.criteria,publishedAt:d.now,author:d.actor,revision:hash(p.criteria)})
  }
  check(job&&valid(p.sample),'UNPUBLISHED_RUBRIC')
  const key=hash([p.job,p.sample]),prior=await d.get('work-sample',key)
  if(action==='acknowledge'){
    fields(p,['job','sample','reviewedRevision'])
    check(prior?.state==='HUMAN_REVIEW_REQUIRED' && prior.author!==d.actor && p.reviewedRevision===prior.digest,'INDEPENDENT_REVIEW_REQUIRED')
    return d.put('work-sample',key,{...prior,state:'REVIEWED',reviewer:d.actor,reviewedAt:d.now})
  }
  fields(p,['job','sample','source'])
  check(action==='scoreEvidence'&&!prior,'INVALID_SAMPLE')
  const {value,ref}=await approved(d,p.source,'competency')
  fields(value,['job','sample','evidence'])
  check(value.sample===p.sample&&value.job===p.job&&Array.isArray(value.evidence)&&
    value.evidence.length===job.criteria.length,'MISSING_EVIDENCE')
  for(const item of value.evidence){
    fields(item,['skill','completed','possible'])
    check(skills.has(item.skill)&&uint(item.completed)<=uint(item.possible,1)&&item.possible<=10000,'SKILL_NOT_ALLOWED')
  }
  const breakdown=job.criteria.map(({skill,weight})=>{
    const ev=value.evidence.find(x=>x.skill===skill)
    check(ev,'MISSING_EVIDENCE')
    return {...ev,weight,pointsHundredths:Math.round(weight*100*ev.completed/ev.possible)}
  })
  // Scores describe work samples only. No candidate identity, rank, short list or employment decision.
  const result={job:p.job,sample:p.sample,ref,rubric:job.revision,breakdown,score:breakdown.reduce((a,b)=>a+b.pointsHundredths,0)/100}
  return d.put('work-sample',key,{...result,state:'HUMAN_REVIEW_REQUIRED',decision:null,author:d.actor,digest:hash(result)})
}

async function sync(d,action,p){
  fields(p,['connectorId','events'])
  check(action==='sync'&&Array.isArray(p.events)&&p.events.length>0&&p.events.length<=500,'BAD_BATCH')
  const [connector]=await d.rows("SELECT id FROM integration_registry WHERE tenant_id=$1 AND id=$2 AND is_enabled AND status='ACTIVE' FOR SHARE",
    [d.tenant,uint(p.connectorId,1)])
  check(connector,'INACTIVE_CONNECTOR')
  const stream=String(connector.id),before=await d.get('cursor',stream)
  let watermark=before?.watermark??0,applied=0,replayed=0
  const receipts=[]
  for(const event of p.events){
    fields(event,['seq','eventId','recordId','value','occurredAt'])
    check(valid(event.eventId)&&valid(event.recordId)&&uint(event.occurredAt,1)<=d.now,'BAD_EVENT')
    uint(event.seq,1);uint(event.value)
    const entryKey=hash([stream,event.eventId]),prior=await d.get('sync-event',entryKey)
    if(prior){check(prior.digest===hash(event),'CONFLICTING_EVENT');replayed++;receipts.push({...prior,replay:true});continue}
    check(event.seq===watermark+1,'WATERMARK_GAP')
    const receipt={eventId:event.eventId,digest:hash(event),seq:event.seq,lagMs:d.now-event.occurredAt}
    await d.put('mirror',hash([stream,event.recordId]),{...event,connectorId:connector.id})
    await d.put('sync-event',entryKey,receipt)
    watermark=event.seq;applied++;receipts.push(receipt)
  }
  if(applied)await d.put('cursor',stream,{watermark,updated:d.now})
  return {connectorId:connector.id,watermark,previous:before?.watermark??0,applied,replayed,receipts}
}

const handlers={'capability-11':leads,'capability-12':sale,'capability-13':support,'capability-14':route,'capability-20':competency,'capability-31':sync}
export const capabilities=Object.freeze(Object.keys(handlers))
// actorId, permissions and tenantId are injected by the trusted caller, never the request.
export async function executeBusiness(pool,context,request){
  const {tenantId:tenant,actorId:actor,permissions}=context
  fields(request,['capability','requestId','action','payload'])
  const {capability,requestId,action,payload}=request
  check(valid(tenant)&&!['default','1'].includes(tenant)&&uint(actor,1)&&valid(requestId),'INVALID_SCOPE')
  check(Object.hasOwn(handlers,capability)&&Array.isArray(permissions)&&permissions.includes(capability),'FORBIDDEN')
  scope(request,tenant)
  const input=hash(request),client=await pool.connect()
  try{
    const rows=async(text,params=[])=>(await client.query(text,params)).rows
    await rows('BEGIN')
    await rows("SELECT set_config('hrb.local_tenant',$1,true),set_config('hrb.search_tenant',$1,true)",[tenant])
    const allowed=await rows(`SELECT 1 FROM users u JOIN tenant_memberships m ON m.user_open_id=u.openid
      JOIN tenants t ON t.id=m.tenant_id WHERE u.id=$1 AND m.tenant_id=$2 AND t.is_active
      AND m.status='active' AND u.status='active' FOR SHARE OF u,m,t`,[actor,tenant])
    check(allowed.length===1,'FORBIDDEN_MEMBERSHIP')
    await rows("SELECT pg_advisory_xact_lock(hashtextextended('business:'||$1::text,0))",[tenant])
    const [old]=await rows('SELECT * FROM hrb_local.business_receipts WHERE tenant=$1 AND request_id=$2',[tenant,requestId])
    if(old){
      check(old.input_sha256===input&&old.actor===actor&&old.output_sha256===hash(old.outcome),'IDEMPOTENCY_CONFLICT')
      await rows('COMMIT')
      return {requestId,capability,input_sha256:input,output_sha256:old.output_sha256,result:old.outcome,replayed:true}
    }
    const get=async(kind,key)=>(await rows('SELECT data FROM hrb_local.business_records WHERE tenant=$1 AND kind=$2 AND key=$3',[tenant,kind,key]))[0]?.data
    const put=async(kind,key,value)=>(await rows(`INSERT INTO hrb_local.business_records(tenant,kind,key,data) VALUES($1,$2,$3,$4)
      ON CONFLICT(tenant,kind,key) DO UPDATE SET data=excluded.data,changed=clock_timestamp() RETURNING data`,[tenant,kind,key,value]))[0].data
    const now=Number((await rows('SELECT floor(extract(epoch FROM clock_timestamp())*1000) ms'))[0].ms)
    const result=await handlers[capability]({actor,tenant,rows,get,put,now},action,payload)
    const output=hash(result)
    await rows('INSERT INTO hrb_local.business_receipts(tenant,request_id,actor,capability,input_sha256,output_sha256,outcome) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [tenant,requestId,actor,capability,input,output,result])
    await rows('COMMIT')
    return {requestId,capability,input_sha256:input,output_sha256:output,result,replayed:false}
  }catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}
}
