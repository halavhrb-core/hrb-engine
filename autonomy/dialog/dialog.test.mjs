import {test,after,before} from 'node:test'
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import pg from 'pg'
import {dialog,install} from './index.mjs'
import {publisher,install as installPublish} from '../publish/index.mjs'
import {sha} from '../sectors/primitives.mjs'
const db=new URL(process.env.DATABASE_URL)
assert.equal(db.hostname,'127.0.0.1')
assert.ok(db.pathname.endsWith('_test'))
const admin=new pg.Pool({connectionString:db.href})
const role='dialog_test_'+randomBytes(8).toString('hex')
db.username=role
const pool=new pg.Pool({connectionString:db.href,max:14})
const tenant='lab-a',actor='reader',key=randomBytes(32).toString('hex')
function makeDoc(id,question,text){
 return {id,tenant,question,text,verified:true,revoked:false,version:'1',purpose:'advisor',sha256:sha(text),
 validFrom:'2026-01-01T00:00:00Z',expires:'2099-01-01T00:00:00Z'}
}
const docs=new Map([['ref7',makeDoc('ref7','Which gate is listed?','Gate 4')],
 ['ref8',makeDoc('ref8','What shipment is at Gate 4?','Shipment 8')]])
const grants=['advisor:read','capability-05','ai-automation']
const host={tenant,actor,bearer:'Bearer '+key,authorize:async(token,s)=>token===key&&docs.has(s)?
 {user:actor,tenant,grants,document:docs.get(s)}:null}
const api=dialog(pool,host)
const app=(role,name)=>publisher(pool,{role,actor:name,tenant})
const reviewer=app('reviewer','quality'),worker=app('worker','execution'),recipient=app('recipient',actor)
const first={request_id:'dialog-1',session:'gate',source:'ref7'}
const next={request_id:'dialog-2',session:'gate',source:'ref8'}
const claims=[]
before(async()=>{
 await installPublish(admin);await install(admin);await install(admin)
 await admin.query(`CREATE ROLE ${role} LOGIN NOBYPASSRLS;
 GRANT USAGE ON SCHEMA hrb_dialog,hrb_publish TO ${role};
 GRANT SELECT,INSERT,UPDATE ON ALL TABLES IN SCHEMA hrb_publish TO ${role};
 GRANT SELECT,INSERT ON ALL TABLES IN SCHEMA hrb_dialog TO ${role};`)
 await recipient.subscribe('work',true)
})
after(async()=>{await Promise.all([admin.end(),pool.end()])})
async function deliver(input,question,previous=null){
 const draft=await api.draft({...input,question,previous})
 await reviewer.preview(draft.id)
 await reviewer.approve(draft.id,draft.digest)
 const ack=await worker.work()
 assert.equal(ack.id,input.request_id)
 assert.equal(ack.status,'sent')
 return ack.delivery_id
}
test('signed-in member only, independent work review and durable delivery required',async()=>{
 const draft={...first,question:'Which gate is listed?'}
 await assert.rejects(dialog(pool,{...host,actor:'other'}).draft(draft),/DENIED/)
 await assert.rejects(dialog(pool,{...host,bearer:'Bearer '+'a'.repeat(32)}).draft(draft),/DENIED/)
 await assert.rejects(api.draft({...draft,tenant:'lab-b'}),/BAD_REQUEST/)
 await api.draft(draft)
 await assert.rejects(api.run(first),/DELIVERY_REQUIRED/)
 await assert.rejects(api.draft({...draft,question:'tampered'}),/ID_CONFLICT/)
 const firstAck=await deliver(first,draft.question)
 await assert.rejects(api.run({...first,session:'other'}),/SESSION_MISMATCH/)
 await assert.rejects(api.run({...first,source:'ref8'}),/SESSION_MISMATCH/)
 const res=await Promise.all(Array.from({length:12},()=>api.run(first)))
 assert.equal(res.filter(r=>!r.replay).length,1)
 assert.equal(new Set(res.map(r=>r.receipt.execution_id)).size,1)
 const receipt=res[0].receipt
 assert.equal(receipt.delivery_id,firstAck)
 assert.equal(receipt.answer,'Gate 4')
 assert.equal(receipt.mode,'qwen')
 claims.push(receipt)
})
test('second turn resolves the prior answer, persists context, and rejects stale sessions',async()=>{
 await deliver(next,'What shipment is at {last}?',first.request_id)
 const second=await api.run(next)
 assert.equal(second.receipt.question,'What shipment is at Gate 4?')
 assert.equal(second.receipt.answer,'Shipment 8')
 assert.equal(second.receipt.previous,first.request_id)
 claims.push(second.receipt)
 const reopened=dialog(pool,host)
 assert.deepEqual((await reopened.history('gate')).map(m=>m.content),[
   'Which gate is listed?','Gate 4','What shipment is at Gate 4?','Shipment 8'])
 assert.equal((await reopened.run(next)).receipt.execution_id,second.receipt.execution_id)
 const stale={...first,request_id:'stale'}
 await deliver(stale,'Which gate is listed?',first.request_id)
 await assert.rejects(api.run(stale),/CONTEXT_CONFLICT/)
 const foreign={...next,session:'other',request_id:'foreign'}
 await deliver(foreign,'What shipment is at {last}?',first.request_id)
 await assert.rejects(api.run(foreign),/CONTEXT_CONFLICT/)
})
test('revocation, membership and session isolation also apply on replay',async()=>{
 docs.get('ref7').revoked=true
 await assert.rejects(api.history('gate'),/SOURCE_DENIED/)
 await assert.rejects(api.run(next),/SOURCE_DENIED/)
 docs.get('ref7').revoked=false
 await assert.rejects(dialog(pool,{...host,tenant:'lab-b'}).run(first),/DENIED/)
 assert.deepEqual(await dialog(pool,{...host,tenant:'lab-b'}).history('gate'),[])
 assert.deepEqual(await dialog(pool,{...host,actor:'other'}).history('gate'),[])
 assert.deepEqual(await api.history('other'),[])
 await recipient.subscribe('work',false)
 await assert.rejects(api.run(first),/DELIVERY_REQUIRED/)
 await recipient.subscribe('work',true)
})
test('three failed authorizations in worker stop retries; no false finalized turn',async()=>{
 const bad={...first,request_id:'retry',session:'retry'}
 await deliver(bad,'Which gate is listed?')
 for(let i=0;i<3;i++){
  let n=0
  const racing=dialog(pool,{...host,authorize:async(...args)=>++n===3?null:host.authorize(...args)})
  await assert.rejects(racing.run(bad),/DENIED/)
 }
 await assert.rejects(api.run(bad),/ATTEMPT_LIMIT/)
 assert.deepEqual(await api.history('retry'),[])
})
test('database reread, append-only policy, durable evidence and restricted worker',async()=>{
 const {rows:audit}=await admin.query('SELECT request_id,audit_event AS event FROM hrb_dialog.attempts ORDER BY observed_at')
 assert.equal(audit.length,5)
 assert.equal(audit.filter(r=>!r.event.error).length,2)
 for(const c of claims){
  const event=audit.find(x=>x.request_id===c.request_id).event
  assert.equal(event.receipt,c.audit)
  assert.equal(event.mode,'qwen')
  assert.equal(event.external_cost_sar,0)
 }
 const {rows}=await admin.query('SELECT * FROM hrb_dialog.turns ORDER BY seq')
 assert.equal(rows.length,2)
 assert.equal(JSON.stringify(rows).includes(key),false)
 assert.equal(JSON.stringify(audit).includes(key),false)
 const client=await pool.connect()
 try{
  await client.query("SELECT set_config('hrb.local_tenant','lab-b',false),set_config('hrb.dialog_actor','reader',false)")
  assert.equal((await client.query('SELECT * FROM hrb_dialog.turns')).rowCount,0)
  await client.query("SELECT set_config('hrb.local_tenant','lab-a',false)")
  assert.equal((await client.query('SELECT * FROM hrb_dialog.turns')).rowCount,2)
  await assert.rejects(client.query('DELETE FROM hrb_dialog.turns'),{code:'42501'})
 }finally{client.release(true)}
 const files=['index.mjs','dialog.test.mjs','install.sql','../builders/contracts/advisor.mjs','../builders/local-inference.mjs',
   '../publish/install.sql','../publish/index.mjs','../sectors/operations.mjs','../sectors/primitives.mjs']
 const manifest=Object.fromEntries(files.map(p=>[p,sha(readFileSync(new URL(p,import.meta.url),'utf8'))]))
 const evidence={timestamp:new Date().toISOString(),agent:'ai-automation',capability:'capability-05',
  scope:'Synthetic tenant, local Qwen via createAdvisor and temporary PostgreSQL. Internal delivery only.',
  manifest,source_sha256:sha(manifest),concurrentFirstTurnRequests:12,firstTurnExecutions:1,turns:rows.length,
  persistedMessages:rows.flatMap(r=>r.messages).length,blockedAttempts:3,foreignRows:0,paidCalls:0,claims,audit}
 if(process.env.HRB_DIALOG_PROOF==='1')writeFileSync(new URL('receipt.json',import.meta.url),JSON.stringify(evidence,null,2)+'\n')
})
