// Private pipe to live.py. No payloads, answers or credentials go to the journal.
import {readFileSync} from 'node:fs'
import {request} from 'node:http'
import {isDeepStrictEqual as eq} from 'node:util'
import {pathToFileURL} from 'node:url'
import {setTimeout as sleep} from 'node:timers/promises'
import pg from 'pg'
import {build,today} from '../../autonomy/run.mjs'
import {execute,knowledge} from '../../autonomy/sectors/index.mjs'
import {check,sha} from '../../autonomy/sectors/primitives.mjs'
import {dailySummary} from '../../autonomy/transport/receipt.mjs'
import {validate} from './n8n-gate.mjs'

const ids=JSON.parse(readFileSync(new URL('../../config/source-bound-agents.json',import.meta.url)))
  .agents.filter(a=>a.enabled&&a.private_owner_only).map(a=>a.id)

export function invoke(token) {
  check(/^[0-9a-f]{64}$/.test(token),'DAILY_CREDENTIAL')
  // Fixed loopback destination, no redirects, one request only, bounded response.
  return new Promise((resolve,reject)=>{
    const req=request({host:'127.0.0.1',port:15788,path:'/webhook/hrb-autonomy-daily',
      method:'POST',agent:false,signal:AbortSignal.timeout(150000),
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+token}},res=>{
      let body=''
      res.setEncoding('utf8')
      res.on('error',reject)
      res.on('data',part=>{
        body+=part
        if(body.length>32768)res.destroy(Error('OVERSIZE_SUMMARY'))
      })
      res.on('end',()=>{
        try {
          check(res.statusCode===200,'N8N_STATUS')
          resolve(JSON.parse(body))
        } catch { reject(Error('N8N_DAILY_RESPONSE')) }
      })
    })
    req.on('error',reject)
    req.end('{}')
  })
}

async function snapshot(db,tenant,day,lab) {
  await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
  try {
    const {rows:[session]}=await db.query(`select set_config('hrb.local_tenant',$1,true),
      (now() at time zone 'Asia/Riyadh')::date::text as day,current_user as login,current_database() as db,
      (not rolsuper and not rolbypassrls and not rolcreaterole and not rolcreatedb and not rolreplication)
      as limited from pg_roles where rolname=current_user`,[tenant])
    check(session.limited && session.day===day && session.login==='hrb_autonomy' &&
      (lab ? tenant==='lab-a' && session.db==='hrb_autonomy_test' :
        session.db==='hrb_autonomy' && !['lab-a','lab-b','default','1'].includes(tenant)),'DATABASE_IDENTITY')
    const {rows:[quota]}=await db.query(`select count(*)::int as used,bool_or(day>$2) as future
      from hrb_local.daily where tenant=$1`,[tenant,day])
    const {rows:[daily]}=await db.query('select ids,build from hrb_local.daily where tenant=$1 and day=$2',[tenant,day])
    check(!quota.future && quota.used<=100 && (daily || quota.used<100),'DAILY_CAP')
    const {rows:sources}=await db.query(`select agent,payload,digest,reviewer,synthetic,revoked
      from hrb_local.approved where tenant=$1 and day=$2 and synthetic=$3 and not revoked
      and expires>transaction_timestamp()`,[tenant,day,lab])
    if (!lab) validate(sources,tenant)
    check(sources.length===29,'APPROVAL_LOST')
    if (!daily) return null
    const requests=ids.map(id=>'daily-'+day+'-'+id)
    check(daily.build===build && eq(daily.ids,requests),'DAILY_DRIFT')
    const {rows}=await db.query(`select agent,request_id,payload,digest,result,state,attempts,error_class
      from hrb_local.requests where tenant=$1 and left(request_id,17)='daily-'||$2||'-'
      order by array_position($3::text[],request_id)`,[tenant,day,requests])
    check(rows.length===29 && rows.every((r,i)=>r.request_id===requests[i] && r.agent===ids[i]
      && !r.error_class && (r.state==='succeeded' && r.attempts===1 || r.state==='pending' && r.attempts===0)),
      'DAILY_QUEUE_INTEGRITY')
    if(rows.some(row=>row.state==='pending'))return {pending:true}
    return {rows,sources,used:quota.used}
  } finally {
    await db.query('ROLLBACK')
  }
}

export function verifyRows(data,tenant,day,lab=false) {
  const results=[]
  let foreign_rejected=0
  for (const [i,row] of data.rows.entries()) {
    const id=ids[i],rid='daily-'+day+'-'+id
    const source=data.sources.find(r=>r.agent===id)
    check(source && source.synthetic===lab && source.revoked===false && source.reviewer?.trim() &&
      sha(source.payload)===source.digest,'UNVERIFIED_SOURCE')
    const operations=JSON.parse(source.payload)
    const body=JSON.stringify({id,rid,day,build,operations,source:source.digest,task:knowledge[id].operation})
    check(row.payload===body && sha(body)===row.digest && operations.length===29 &&
      new Set(operations.map(sha)).size===29,'INPUT_DRIFT')
    const result=row.result, proof=result?.receipt
    check(result?.agent_id===id && result.request_id===rid && result.answer_status==='ANSWERABLE' &&
      /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(result.execution_id) &&
      proof?.build===build && proof.synthetic===lab && proof.external_calls===0 &&
      proof.scope==='LOCAL_COMPUTATION' && proof.agent_id===id && typeof proof.at==='string' &&
      new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date(proof.at))===day,
      'RECEIPT_POLICY')
    const answers=operations.map((op,n)=>{
      check(op.tenantId===tenant && op.synthetic===lab,'TENANT_DRIFT')
      const out=execute(id,op,{tenantId:tenant})
      check(out.external_calls===0 && out.synthetic===lab && out.tenantId===tenant,'PROVIDER_POLICY')
      const child={agent_id:id,status:'SUCCEEDED',operation_id:sha([tenant,rid,id,n]),operation:out.operation,
        input_sha256:out.input_sha256,output_sha256:out.output_sha256,source_sha256:source.digest,
        knowledge_sha256:out.knowledge_sha256}
      check(eq(proof.children[n],child),'OPERATION_DRIFT')
      let rejected=false
      try { execute(id,op,{tenantId:tenant==='lab-a'?'lab-b':'lab-a'}) }
      catch(e){ rejected=e.message==='TENANT_MISMATCH' }
      check(rejected,'TENANT_LEAK')
      foreign_rejected++
      return out.result
    })
    check(result.answer===JSON.stringify(answers),'ANSWER_DRIFT')
    results.push(result)
  }
  const summary=dailySummary({results,day,build},ids)
  return {report:{day,build,results,summary,mode:lab?'ISOLATED_SYNTHETIC':'AUTHORIZED_LOCAL'},
    foreign_rejected,cycles:data.used}
}

export async function exercise(db,tenant,send,{lab=false}={}) {
  const day=today()
  let data=await snapshot(db,tenant,day,lab)
  const dispatched=!data
  let response
  if(dispatched) {
    response=await send()
    data=await snapshot(db,tenant,day,lab)
  }
  // Another invocation or the 09:00 schedule can own today's work. Never redispatch it.
  for(let retry=0; data?.pending && retry<30;retry++){
    await sleep(1000)
    data=await snapshot(db,tenant,day,lab)
  }
  check(data && !data.pending && day===today(),'INCOMPLETE_DAILY')
  const proof=verifyRows(data,tenant,day,lab)
  if(dispatched)check(eq(response,proof.report.summary),'N8N_SUMMARY_DRIFT')
  return {...proof,dispatched}
}

async function main(){
  const token=readFileSync(0,'utf8')
  const {HRB_LOCAL_TENANT:tenant,DATABASE_URL:url}=process.env
  check(!process.env.HRB_LAB && /^[A-Za-z0-9_.:-]{1,150}$/.test(tenant) &&
    /^postgresql:\/\/hrb_autonomy:[A-Za-z0-9_.-]{20,}@127\.0\.0\.1:5432\/hrb_autonomy$/.test(url),'LIVE_ONLY')
  const db=new pg.Client({connectionString:url,connectionTimeoutMillis:5000,statement_timeout:10000})
  await db.connect()
  try { process.stdout.write(JSON.stringify(await exercise(db,tenant,()=>invoke(token)))) }
  finally { await db.end() }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  main().catch(e=>{
    console.error(/^[A-Z_]+$/.test(e.message)?e.message:'LIVE_VERIFICATION')
    process.exitCode=65
  })
}
