import {createHash,randomUUID,timingSafeEqual} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {createServer} from 'node:http'
import {pathToFileURL} from 'node:url'
import pg from 'pg'
import {execute, knowledge} from './sectors/index.mjs'
import {check,sha,scope} from './sectors/primitives.mjs'
import {dailySummary,finalReceipt} from './transport/receipt.mjs'

const read=p=>readFileSync(new URL(p,import.meta.url))
const agents=JSON.parse(read('../config/source-bound-agents.json')).agents.filter(a=>a.enabled&&a.private_owner_only)
const ids=agents.map(a=>a.id)
const allowed=JSON.parse(read('../config/orchestration-workspace.json')).specialists.map(a=>a.agent_id)
check(new Set(ids).size===29 && new Set(allowed).size===28 && ids.every(id=>knowledge[id]&&(id==='coordinator'||allowed.includes(id))),'REGISTRY_DRIFT')
export const build=sha(['run.mjs','install.sql','sectors/fixtures.mjs','../integrations/n8n/scripts/operation-guard.sql','sectors/index.mjs','sectors/primitives.mjs','sectors/knowledge.json','sectors/commerce.mjs','sectors/field.mjs','sectors/operations.mjs','transport/receipt.mjs','../config/source-bound-agents.json','../config/orchestration-workspace.json','../shared/office-services.mjs','../shared/office-readiness.mjs','../shared/resident-investment-readiness.mjs','../integrations/n8n/workflows/hrb-private-agents-and-runtime.json'].map(p=>[p,sha(read(p).toString())]))
export const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date())
const valid=id=>typeof id==='string'&&/^[a-zA-Z0-9_.:-]{1,150}$/.test(id)
const asHash=v=>createHash('sha256').update(v).digest()
export function runner(pool,tenant,{lab=false}={}){
 check(valid(tenant)&&!['default','1'].includes(tenant),'NO_MEMBERSHIP')
 async function txn(fn){
  const c=await pool.connect()
  try {
   await c.query('BEGIN')
   const r=await c.query("SELECT set_config('hrb.local_tenant',$1,true),current_database() db",[tenant])
   if(lab)check(tenant==='lab-a' && r.rows[0].db.endsWith('_test'),'LAB_ONLY')
   const result=await fn(c);await c.query('COMMIT');return result
  }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
 }
 async function sources(c,day){
  const {rows}=await c.query("SELECT agent,payload,digest,reviewer FROM hrb_local.approved WHERE tenant=$1 AND day=$2 AND synthetic=$3 AND NOT revoked AND expires>clock_timestamp() FOR SHARE",[tenant,day,lab])
  return new Map(rows.map(r=>[r.agent,r]))
 }
 async function enqueue(requests, daily=false){
  const day=today()
  return txn(async c=>{
   const src=await sources(c,day)
   if(daily){
    check(src.size===29&&ids.every(id=>src.has(id)),'MISSING_APPROVED_INPUT')
    requests=ids.map(agent_id=>({agent_id,request_id:'daily-'+day+'-'+agent_id,task:knowledge[agent_id].operation}))
   }
   check(Array.isArray(requests)&&requests.length>=1&&requests.length<=29&&new Set(requests.map(q=>q.request_id)).size===requests.length,'INVALID_BATCH')
   const qs=requests.map(q=>{
    const {agent_id:id,request_id:rid}=q
    check(valid(rid)&&ids.includes(id)&&(!q.operation_class||q.operation_class==='READ_ONLY')&&(daily||!rid.startsWith('daily-')),'REQUEST_POLICY')
    scope(q,tenant)
    const s=src.get(id)
    check(s&&sha(s.payload)===s.digest&&s.reviewer&&knowledge[id].rules.length,'UNVERIFIED_SOURCE')
    const data=JSON.parse(s.payload)
    check(Array.isArray(data)&&data.length===29&&new Set(data.map(sha)).size===29,'SLOTS')
    const operations=q.operations??(q.input?[q.input]:data)
    check(Array.isArray(operations)&&[1,29].includes(operations.length)&&(!daily||operations.length===29),'SLOTS')
    const hashes=new Set(data.map(sha))
    check(operations.every(x=>x.tenantId===tenant&&Boolean(x.synthetic)===lab&&hashes.has(sha(x)))&&new Set(operations.map(sha)).size===operations.length,'SOURCE_MISMATCH')
    const body=JSON.stringify({id,rid,day,build,operations,source:s.digest,task:q.task})
    return {rid,id,body,digest:sha(body)}
   })
   if(daily){
    await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",['daily:'+tenant])
    const {rows:[quota]}=await c.query('SELECT count(*)::int AS used, count(*) FILTER (WHERE day=$2)::int AS seen FROM hrb_local.daily WHERE tenant=$1',[tenant,day])
    check(quota.seen || quota.used<100,'DAILY_CAP_REACHED')
    await c.query('INSERT INTO hrb_local.daily VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING',[tenant,day,build,JSON.stringify(qs.map(q=>q.rid))])
    const {rows}=await c.query('SELECT build FROM hrb_local.daily WHERE tenant=$1 AND day=$2',[tenant,day])
    check(rows[0].build===build,'DAILY_BUILD_CHANGED')
   }
   for(const q of [...qs].sort((a,b)=>a.rid.localeCompare(b.rid))){
    const r=await c.query('INSERT INTO hrb_local.requests(tenant,request_id,agent,digest,payload) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING request_id',[tenant,q.rid,q.id,q.digest,q.body])
    if(!r.rowCount){
     const old=await c.query('SELECT digest FROM hrb_local.requests WHERE tenant=$1 AND request_id=$2',[tenant,q.rid])
     check(old.rows[0]?.digest===q.digest,'IDEMPOTENCY_CONFLICT')
    }
   }
   return qs.map(q=>q.rid)
  })
 }
 async function handle(rid){
  return txn(async c=>{
   const {rows:[row]}=await c.query('SELECT * FROM hrb_local.requests WHERE tenant=$1 AND request_id=$2 FOR UPDATE',[tenant,rid])
   check(row&&row.state!=='dead','UNKNOWN_OR_DEAD')
   const req=JSON.parse(row.payload)
   check(sha(row.payload)===row.digest&&req.build===build&&req.day===today(),'STALE_REQUEST')
   const approved=(await sources(c,req.day)).get(row.agent)
   check(approved&&approved.digest===req.source,'SOURCE_REVOKED')
   if(row.result){check(finalReceipt(row.result,rid,row.agent,req.operations.length),'CORRUPT_RESULT');return {...row.result,replayed:true}}
   await c.query('SAVEPOINT attempt')
   try {
    const {operations,id}=req
    const keys=operations.map((x,i)=>({tenant_id:tenant,action:'hrb.local.'+id,operation_id:sha([tenant,rid,id,i])}))
    const {rows:admit}=await c.query('SELECT * FROM hrb_n8n_guard.admit($1::jsonb)',[JSON.stringify(keys)])
    check(admit.length===operations.length&&admit.every(x=>x.status==='accepted'),'CONFLICTING_GUARD')
    const outputs=operations.map(x=>execute(id,x,{tenantId:tenant}))
    const children=outputs.map((x,i)=>({agent_id:id,status:'SUCCEEDED',operation_id:keys[i].operation_id,operation:x.operation,input_sha256:x.input_sha256,output_sha256:x.output_sha256,source_sha256:req.source,knowledge_sha256:x.knowledge_sha256}))
    const execution_id=randomUUID()
    const receipt={request_id:rid,execution_id,agent_id:id,final:true,build,children,synthetic:lab,scope:'LOCAL_COMPUTATION',at:new Date().toISOString(),external_calls:0}
    const result={request_id:rid,agent_id:id,execution_id,receipt,status:'SUCCEEDED',answer_status:'ANSWERABLE',answer:JSON.stringify(outputs.map(x=>x.result))}
    check(finalReceipt(result,rid,id,operations.length),'MALFORMED_RESULT')
    await c.query("UPDATE hrb_local.requests SET state='succeeded',attempts=attempts+1,result=$3,error_class=NULL WHERE tenant=$1 AND request_id=$2",[tenant,rid,JSON.stringify(result)])
    return result
   } catch(e){
    await c.query('ROLLBACK TO SAVEPOINT attempt')
    await c.query("UPDATE hrb_local.requests SET attempts=attempts+1,error_class='LOCAL_EXECUTION_FAILED',state=CASE WHEN attempts>=2 THEN 'dead' ELSE 'pending' END WHERE tenant=$1 AND request_id=$2",[tenant,rid])
    return {request_id:rid,status:'FAILED',receipt:{final:false}}
   }
  })
 }
 async function run(reqs,daily=false){
  const keys=await enqueue(reqs,daily),results=[]
  for(const k of keys)results.push(await handle(k))
  const report={results,day:today(),build,mode:lab?'ISOLATED_SYNTHETIC':'AUTHORIZED_LOCAL'}
  if(daily)report.summary=dailySummary(report,ids)
  return report
 }
 async function resume(){
  const rows=await txn(async c=>(await c.query("SELECT request_id FROM hrb_local.requests WHERE tenant=$1 AND state='pending' AND payload::jsonb->>'day'=$2 AND payload::jsonb->>'build'=$3 ORDER BY created LIMIT 100",[tenant,today(),build])).rows)
  return Promise.allSettled(rows.map(r=>handle(r.request_id)))
 }
 return {run,enqueue,handle,resume}
}
export function server(worker,key){
 check(key?.length>=32,'MISSING_CREDENTIAL')
 return createServer(async(req,res)=>{
  res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store')
  if(req.method!=='POST'||!['/v1/daily','/v1/batch'].includes(req.url)||!timingSafeEqual(asHash(req.headers.authorization||''),asHash('Bearer '+key))){res.writeHead(403);return res.end('{}')}
  try {
   let bytes=0;const parts=[]
   for await(const chunk of req){bytes+=chunk.length;check(bytes<=12*1024*1024,'LIMIT');parts.push(chunk)}
   const payload=JSON.parse(Buffer.concat(parts).toString()||'{}')
   const result=await worker.run(payload.requests,req.url==='/v1/daily')
   res.end(JSON.stringify(result))
  }catch(e){res.writeHead(422);res.end(JSON.stringify({status:'BLOCKED',reason:/^[A-Z_]+$/.test(e.message)?e.message:'LOCAL_FAILURE'}))}
 })
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const pool=new pg.Pool({connectionString:process.env.DATABASE_URL})
 const worker=runner(pool,process.env.HRB_LOCAL_TENANT,{lab:process.env.HRB_LAB==='1'})
 await worker.resume()
 const service=server(worker,process.env.HRB_LOCAL_TOKEN)
 service.listen(18122,'127.0.0.1')
 process.on('SIGTERM',()=>service.close(()=>pool.end()))
}
