import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {executeBusiness as run,hash,capabilities} from './index.mjs'
import {digest,passages} from '../../server/_core/localSearch.mjs'
const pg=createRequire(import.meta.url)('pg')
const target=new URL(process.env.DATABASE_URL)
assert.equal(target.hostname,'127.0.0.1')
assert.equal(target.pathname,'/hrb_business_test')
const pool=new pg.Pool({connectionString:target.href,max:12})
const rows=async(q,p=[])=>(await pool.query(q,p)).rows
const accepted=[],negative=[],receipts=[]
const tenant='biz-a',other='biz-b'
const actor=async(id,t=tenant)=>{
  const [u]=await rows("INSERT INTO users(openid,tenant_id) VALUES($1,$2) RETURNING id",[id,t])
  await rows('INSERT INTO tenant_memberships(user_open_id,tenant_id) VALUES($1,$2)',[id,t])
  return {actorId:u.id,tenantId:t,permissions:capabilities}
}
let a,b,reviewer
const issue=async(n,id,action,payload,context=a)=>{
  const request={capability:'capability-'+n,requestId:id,action,payload}
  const receipt=await run(pool,context,request)
  assert.equal(receipt.output_sha256,hash(receipt.result))
  assert.equal(receipt.input_sha256,hash(request))
  if(!receipt.replayed)receipts.push([id,receipt.input_sha256,receipt.output_sha256])
  return receipt
}
const reject=async(n,id,action,payload,expected,ctx=a)=>{
  await assert.rejects(issue(n,id,action,payload,ctx),expected)
  negative.push([n,id])
}
async function source(id,tag,data){
  const text=typeof data==='string'?data:JSON.stringify(data),sha=digest(text)
  await rows(`INSERT INTO source_registry(tenant_id,source_id,owner_id,classification,purpose,tags,current_version,status,created_at)
   VALUES($1,$2,$3,'TENANT_APPROVED_SOURCE',$4,$5,1,'VERIFIED',1)`,[tenant,id,a.actorId,tag,JSON.stringify([tag])])
  await rows(`INSERT INTO source_versions(tenant_id,source_id,version,sha256,storage_path,status,created_by,created_at,verified_by)
   VALUES($1,$2,1,$3,'local','VERIFIED',$4,1,$5)`,[tenant,id,sha,a.actorId,reviewer.actorId])
  await rows(`INSERT INTO source_gate_results(tenant_id,source_id,version,gate_id,status,evaluated_at,evaluated_by)
   SELECT $1,$2,1,x,'PASS',1,'qa' FROM unnest(ARRAY['G1_INGESTION','G2_FRESHNESS','G3_AUTHORITY','G4_CONSISTENCY','G5_PURPOSE_FIT']) x`,[tenant,id])
  await rows('SELECT hrb_search_attach($1,$2,$3,1,$4,$5,$6::jsonb)',[tenant,a.actorId,id,text,sha,JSON.stringify(passages(text))])
}
async function support(id,kind,desc,minutes=0,priority='NORMAL'){
  await rows(`INSERT INTO support_cases(tenant_id,requested_by,case_id,case_type,title,description,severity,created_at)
   VALUES($1,$2,$3,$4,'sample',$5,$6,now()-$7::int*interval '1 minute')`,[tenant,a.actorId,id,kind,desc,priority,minutes])
}
try{
  await rows("INSERT INTO tenants(id,name) VALUES('biz-a','A'),('biz-b','B')")
  a=await actor('biz-author');b=await actor('biz-other',other);reviewer=await actor('biz-review')
  await source('lead-yes','lead',{lead:'prospect-one',need:true,budget:true,authority:false,timeline:true})
  await source('lead-no','lead',{lead:'prospect-two',need:false,budget:true,authority:false,timeline:false})
  const prospect={lead:'prospect-one',source:'lead-yes'}
  await reject(11,'cross-tenant','qualify',prospect,/UNVERIFIED_SOURCE/,b)
  const lead=(await issue(11,'qualify','qualify',prospect)).result
  assert.equal(lead.score,80);assert.equal(lead.breakdown.length,4)
  assert.equal((await issue(11,'wait','qualify',{lead:'prospect-two',source:'lead-no'})).result.stage,'FOLLOW_UP')
  await reject(11,'no-convert','convert',{lead:'prospect-two'},/NOT_QUALIFIED/)
  const convert=async()=>issue(11,'convert','convert',{lead:prospect.lead})
  const conv=await Promise.all(Array.from({length:12},convert))
  assert.equal(conv.filter(r=>!r.replayed).length,1)
  await reject(11,'second-convert','convert',{lead:prospect.lead},/NOT_QUALIFIED/)
  assert.equal((await rows('SELECT * FROM customers WHERE tenant_id=$1',[tenant])).length,1)
  accepted.push([11,'scored with approved source, follow-up, conversion, 12 concurrent replays → 1 customer'])

  const customerId=conv[0].result.customerId
  const [{id:itemId}]=await rows("INSERT INTO inventory_items(tenant_id,name,quantity,sell_price,vat_rate) VALUES($1,'part',5,10,15) RETURNING id",[tenant])
  const sale={customerId,order:'sale-01',lines:[{itemId,quantity:3,unitHalalas:1000}]}
  await reject(12,'price','draft',{...sale,lines:[{itemId,quantity:3,unitHalalas:100}]},/PRICE_MISMATCH/)
  await reject(12,'access','draft',sale,/FORBIDDEN/,{...a,permissions:[]})
  await reject(12,'membership','draft',sale,/FORBIDDEN_MEMBERSHIP/,{...a,tenantId:other})
  await reject(12,'duplicate-line','draft',{...sale,lines:[...sale.lines,...sale.lines]},/INVALID_LINE/)
  const orders=await Promise.all(Array.from({length:12},()=>issue(12,'order','draft',sale)))
  assert.equal(orders.filter(r=>!r.replayed).length,1);assert.equal(orders[0].result.total,3450)
  await reject(12,'oversell','draft',{...sale,order:'sale-02'},/NO_STOCK/)
  await reject(12,'duplicate-sale','draft',sale,/ORDER_EXISTS/)
  await reject(12,'order','draft',{...sale,order:'sale-03'},/IDEMPOTENCY_CONFLICT/)
  const [saved]=await rows("SELECT count(*)::int n,sum(line_total) amount FROM sales_order_lines l JOIN sales_orders o ON o.id=l.sales_order_id WHERE o.tenant_id=$1",[tenant])
  assert.equal(saved.n,1);assert.equal(Number(saved.amount),34.5)
  accepted.push([12,'native sales order and line, 12 calls → 1 draft, VAT, permission, stock reservation'])

  await source('support-1','support','تحديث عنوان المتجر من صفحة الإعدادات ثم اختيار حفظ التعديل')
  for(const caseId of ['test-ok','test-bad','test-gap']){
    await support(caseId,'USAGE',caseId==='test-gap'?'تجميع الرواتب والاستحقاقات':'تحديث عنوان المتجر')
    const answer=(await issue(13,'answer-'+caseId,'answer',{caseId})).result
    if(caseId==='test-gap'){assert.equal(answer.state,'ESCALATED');continue}
    assert.equal(answer.sourceId,'support-1')
    const outcome=caseId==='test-ok'?'confirmed':'incorrect'
    const result=(await issue(13,'done-'+caseId,'confirm',{caseId,outcome})).result
    assert.equal(result.state,outcome==='confirmed'?'RESOLVED':'ESCALATED')
  }
  const metrics=(await issue(13,'metrics','metrics',{})).result
  assert.equal(metrics.knowledgeErrorRate,0.5);assert.equal(metrics.resolutionRate,1/3)
  await reject(13,'no-case','answer',{caseId:'test-bad'},/NOT_OPEN/,b)
  await reject(13,'no-confirm','confirm',{caseId:'test-gap',outcome:'confirmed'},/INVALID_REVIEW/)
  accepted.push([13,metrics])

  await support('sla','INTEGRATION','adapter issue',0,'HIGH')
  await support('late','INCIDENT','incident',16,'CRITICAL')
  assert.equal((await issue(14,'triage','route',{caseId:'sla'})).result.queue,'connectors')
  assert.equal((await issue(14,'late','route',{caseId:'late'})).result.level,2)
  assert.equal((await issue(14,'before','sweep',{})).result.escalated,0)
  await rows("UPDATE hrb_local.business_records SET data=jsonb_set(data,'{dueAt}',to_jsonb(now()-interval '1 second')) WHERE tenant=$1 AND kind='sla' AND key='sla'",[tenant])
  assert.equal((await issue(14,'due','sweep',{})).result.escalated,1)
  assert.equal((await issue(14,'after','sweep',{})).result.escalated,0)
  await reject(14,'another','route',{caseId:'sla'},/NOT_OPEN/)
  accepted.push([14,'route integration and late incident, before/due/after escalations 0/1/0'])

  const job='db-engineer',sample='sample-01',input={job,sample,source:'assessment-01'}
  await source(input.source,'competency',{job,sample,evidence:[
    {skill:'sql',completed:7,possible:10},{skill:'quality',completed:4,possible:5}]})
  await reject(20,'unpublished','scoreEvidence',input,/UNPUBLISHED_RUBRIC/)
  await reject(20,'not-skill','publishRubric',{job,criteria:[{skill:'personal_attribute',weight:100}]},/SKILL_NOT_ALLOWED/)
  await issue(20,'publish','publishRubric',{job,criteria:[{skill:'sql',weight:60},{skill:'quality',weight:40}]})
  await reject(20,'extra-attributes','scoreEvidence',{...input,name:'private'},/INVALID_FIELDS/)
  const score=(await issue(20,'evidence','scoreEvidence',input)).result
  assert.equal(score.score,74);assert.equal(score.decision,null)
  const ack={job,sample,reviewedRevision:score.digest}
  await reject(20,'self-review','acknowledge',ack,/INDEPENDENT_REVIEW_REQUIRED/)
  assert.equal((await issue(20,'human-review','acknowledge',ack,reviewer)).result.state,'REVIEWED')
  accepted.push([20,'published two-skill rubric, scored sample 74/100, independent human review, no decision'])

  const [{id:connectorId}]=await rows("INSERT INTO integration_registry (tenant_id,name,integration_type,is_enabled,status) VALUES($1,'local','synthetic',true,'ACTIVE') RETURNING id",[tenant])
  const event=seq=>({eventId:'event-'+seq,seq,recordId:'metric',value:seq*10,occurredAt:Date.now()-2000})
  const events=[event(1),event(2)],batch={connectorId,events}
  const first=(await issue(31,'first','sync',batch)).result
  assert.equal(first.watermark,2);assert.ok(first.receipts.every(r=>r.lagMs>=1900))
  assert.equal((await issue(31,'again','sync',batch)).result.replayed,2)
  await reject(31,'skip','sync',{connectorId,events:[event(3),event(5)]},/WATERMARK_GAP/)
  await reject(31,'conflict','sync',{connectorId,events:[{...events[0],value:0}]},/CONFLICTING_EVENT/)
  await reject(31,'other','sync',batch,/INACTIVE_CONNECTOR/,b)
  const next=(await issue(31,'next','sync',{connectorId,events:[event(3)]})).result
  assert.equal(next.previous,2);assert.equal(next.applied,1)
  assert.equal((await rows("SELECT data FROM hrb_local.business_records WHERE tenant=$1 AND kind='mirror'",[tenant]))[0].data.value,30)
  accepted.push([31,'durable mirror, watermark 0→2→2→3, gap rollback, duplicate and conflict handling, lag per event'])
  const persisted=await rows("SELECT request_id,input_sha256,output_sha256,outcome FROM hrb_local.business_receipts WHERE tenant=$1",[tenant])
  assert.equal(persisted.length,receipts.length)
  for(const row of persisted)assert.equal(hash(row.outcome),row.output_sha256)
  const files=['index.mjs','install.sql','check.mjs','../sectors/primitives.mjs','../../server/_core/localSearch.mjs','../../scripts/autonomy/search/schema.sql']
  const sha256=Object.fromEntries(files.map(f=>[f,digest(readFileSync(new URL(f,import.meta.url),'utf8'))]))
  const [versions]=await rows("SELECT current_setting('server_version') pg,extversion vector FROM pg_extension WHERE extname='vector'")
  console.log(JSON.stringify({status:'PASS',scope:'isolated PostgreSQL, synthetic fixtures',...versions,capabilities,
    accepted,negative,receipts,sha256,successPaths:accepted.length,negativePaths:negative.length,persistedReceipts:persisted.length},null,2))
}finally{await pool.end()}
