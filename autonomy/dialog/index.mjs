import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {createAdvisor} from '../builders/contracts/advisor.mjs'
import {model} from '../builders/local-inference.mjs'
import {publisher} from '../publish/index.mjs'
import {dialogReceipt} from '../sectors/operations.mjs'
import {check,sha} from '../sectors/primitives.mjs'

export const install=pool=>pool.query(readFileSync(new URL('install.sql',import.meta.url),'utf8'))
const id=x=>typeof x==='string' && /^[a-zA-Z0-9_-]{1,96}$/.test(x)
const kind='hrb.ai-automation.v1'
const validText=x=>typeof x==='string' && x.trim().length>0 && x.length<=300
const proof=x=>sha([x.request_id,x.execution_id,x.delivery_id,x.session,x.source,x.version,
  x.source_sha256,x.question,x.previous,x.answer_sha256,x.audit,x.tenant,x.actor,x.model,x.job_sha256,x.dialog_sha256])
const exact=(x,keys)=>x && Object.getPrototypeOf(x)===Object.prototype &&
  Object.keys(x).every(k=>keys.includes(k)) && [x.session,x.source,x.request_id].every(id)

// Construct only inside the authenticated host. Publication, review and receipt
// of the work item are separate capability-05 operations. No token enters PG.
export function dialog(pool,{tenant,actor,bearer,authorize}){
 check(id(tenant)&&!['default','1'].includes(tenant)&&id(actor)&&typeof authorize==='function'
   &&typeof bearer==='string'&&/^Bearer [A-Za-z0-9_-]{32,128}$/.test(bearer),'DENIED')
 const key=bearer.slice(7)
 async function authorized(source){
  const principal=structuredClone(await authorize(key,source))
  check(principal?.tenant===tenant&&principal.user===actor&&Array.isArray(principal.grants)&&
    ['advisor:read','ai-automation','capability-05'].every(g=>principal.grants.includes(g)),'DENIED')
  const doc=principal.document
  check(doc?.tenant===tenant&&doc.id===source&&doc.verified===true&&doc.purpose==='advisor'&&
    doc.revoked===false&&id(doc.version)&&typeof doc.text==='string'&&doc.text.trim()&&doc.text.length<=1600&&
    sha(doc.text)===doc.sha256&&validText(doc.question)&&Date.parse(doc.validFrom)<=Date.now()&&
    Date.parse(doc.expires)>Date.now(),'SOURCE_DENIED')
  return principal
 }
 async function tx(session,fn){
  check(id(session),'INVALID_SESSION')
  const c=await pool.connect()
  try{
   await c.query('BEGIN')
   await c.query("SELECT set_config('hrb.local_tenant',$1,true),set_config('hrb.dialog_actor',$2,true)",[tenant,actor])
   await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[JSON.stringify([tenant,actor,session])])
   const query=async(sql,...values)=>(await c.query(sql,[tenant,actor,...values])).rows
   const out=await fn(query)
   await c.query('COMMIT')
   return out
  } catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
 }
 async function read(q,session){
  const turns=await q('SELECT * FROM hrb_dialog.turns WHERE tenant=$1 AND actor=$2 AND session_id=$3 ORDER BY seq LIMIT 33',session)
  check(turns.length<=32,'SESSION_LIMIT')
  let previous=null
  for(const row of turns){
   const r=row.receipt, [user,bot]=row.messages
   const {document}=await authorized(r.source)
   check(r.tenant===tenant&&r.actor===actor&&r.version===document.version&&r.source_sha256===document.sha256&&
     r.question===document.question&&r.answer===document.text&&r.answer_sha256===sha(r.answer)&&
     r.request_id===row.request_id&&r.execution_id===row.execution_id&&r.previous===previous&&
     r.session===session&&r.status==='SUCCEEDED'&&r.final===true&&r.external_calls===0&&row.evidence===proof(r)&&
     user.id===row.request_id&&user.session===session&&user.role==='user'&&user.content===r.question&&
     bot.id===row.execution_id&&bot.session===session&&bot.role==='assistant'&&bot.content===r.answer,'STALE_SESSION')
   previous=row.request_id
  }
  return turns
 }
 async function draft(input){
  check(exact(input,['session','source','request_id','question','previous'])&&validText(input.question),'BAD_REQUEST')
  const {session,source,request_id,question,previous=null}=input
  check(previous===null||id(previous),'BAD_REQUEST')
  const {document}=await authorized(source)
  const body=JSON.stringify({kind,session,source,request_id,question,previous,
    version:document.version,source_sha256:document.sha256})
  return publisher(pool,{tenant,actor,role:'author'}).draft({id:request_id,channel:'work',destination:actor,body})
 }
 async function run(input){
  check(exact(input,['request_id','session','source']),'BAD_REQUEST')
  const {request_id,session,source}=input
  await authorized(source)
  const outcome=await tx(session,async q=>{
   const [job]=await q(`SELECT j.body,j.digest,d.delivery_id,d.content
      FROM hrb_publish.jobs j JOIN hrb_publish.deliveries d USING(tenant,id)
      JOIN hrb_publish.contacts c ON c.tenant=j.tenant AND c.channel=j.channel AND c.recipient=j.destination
      WHERE j.tenant=$1 AND j.author=$2 AND j.destination=$2 AND j.id=$3 AND j.channel='work'
      AND j.state='sent' AND j.reviewer<>j.author AND j.approved IS NOT NULL AND c.enabled FOR SHARE OF c`,request_id)
   check(job&&job.body===job.content&&job.digest===sha([tenant,request_id,actor,'work',actor,job.body]),'DELIVERY_REQUIRED')
   const item=JSON.parse(job.body)
   check(item.kind===kind&&item.request_id===request_id&&item.source===source&&item.session===session
     &&validText(item.question),'SESSION_MISMATCH')
   const turns=await read(q,session)
   const existing=turns.find(t=>t.request_id===request_id)
   if(existing){
    check(existing.receipt.delivery_id===job.delivery_id&&existing.receipt.job_sha256===job.digest,'REPLAY_CONFLICT')
    return {replay:true,receipt:existing.receipt,evidence:existing.evidence}
   }
   check(turns.length<32,'SESSION_LIMIT')
   const last=turns.at(-1)?.receipt
   check(item.previous===(last?.request_id??null),'CONTEXT_CONFLICT')
   check(!item.question.includes('{last}')||last,'NO_CONTEXT')
   // A follow-up may use only the last verified answer in this session. Its
   // resolved wording must match an independently authorized source exactly.
   const question=item.question.replaceAll('{last}',()=>last?.answer)
   const resolve=async(k,s)=>{
    check(k===key&&s===source,'DENIED')
    const principal=await authorized(source)
    const d=principal.document
    check(d.version===item.version&&d.sha256===item.source_sha256&&d.question===question,'SOURCE_MISMATCH')
    return principal
   }
   await resolve(key,source)
   const [{n}]=await q('SELECT count(*)::int n FROM hrb_dialog.attempts WHERE tenant=$1 AND actor=$2 AND request_id=$3',request_id)
   check(n<3,'ATTEMPT_LIMIT')
   const advisor=createAdvisor({authorize:resolve,audit:async event=>{
    await q('INSERT INTO hrb_dialog.attempts(tenant,actor,request_id,attempt,audit_event) VALUES($1,$2,$3,$4,$5)',
      request_id,n+1,event)
   }})
   let answer
   try {answer=await advisor.ask(bearer,{mode:'qwen',tenant,request_id,source,question})}
   catch(e){return {error:e.message}}
   // Context may be revoked while the model is running. Retain the attempt,
   // but never release the response or persist a completed turn on revocation.
   try {
    await read(q,session)
    await resolve(key,source)
   } catch {return {error:'SOURCE_DENIED'}}
   const receipt={request_id,session,tenant,actor,question,source,previous:item.previous,version:answer.version,
     source_sha256:answer.sha256,model,mode:answer.mode,agent_id:'ai-automation',capability:'capability-05',
     execution_id:randomUUID(),delivery_id:job.delivery_id,job_sha256:job.digest,attempt:n+1,
     answer:answer.answer,answer_sha256:sha(answer.answer),audit:answer.receipt,status:'SUCCEEDED',final:true,
     external_calls:0,external_cost_sar:answer.external_cost_sar,elapsed_ms:answer.elapsed_ms}
   check(answer.request_id===request_id && answer.mode==='qwen'&&answer.external_cost_sar===0,'ANSWER_DENIED')
   const checked=dialogReceipt({messages:turns.flatMap(t=>t.messages),request:{id:request_id,session,message:question},receipt})
   receipt.dialog_sha256=checked.evidence
   const evidence=proof(receipt)
   await q(`INSERT INTO hrb_dialog.turns(tenant,actor,session_id,request_id,execution_id,messages,receipt,evidence)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,session,request_id,receipt.execution_id,JSON.stringify(checked.messages.slice(-2)),receipt,evidence)
   return {replay:false,receipt,evidence}
  })
  if(outcome.error)throw Error(outcome.error)
  return outcome
 }
 const history=session=>tx(session,async q=>(await read(q,session)).flatMap(t=>t.messages))
 return {draft,run,history}
}
