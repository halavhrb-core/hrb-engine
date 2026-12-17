import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {approve,propose} from './approve.mjs'
import {fixture} from '../sectors/index.mjs'
import {sha} from '../sectors/primitives.mjs'
const pg=createRequire(import.meta.url)('pg')
const url=new URL(process.env.DATABASE_URL)
assert.equal(url.hostname,'127.0.0.1')
assert.equal(url.pathname,'/hrb_guard_test')
assert(!url.search)
const pool=user=>{
 const u=new URL(url)
 u.username=user
 return new pg.Pool({connectionString:u.href,max:5})
}
const admin=pool(url.username),owner=pool('approval_owner'),review=pool('approval_reviewer'),other=pool('approval_other')
const rows=async(sql,...params)=>(await admin.query(sql,params)).rows
const first=async(sql,...params)=>(await rows(sql,...params))[0]
const tenant='lab-a'
const checks=[]
const test=async(name,fn)=>{await fn();checks.push(name)}
const job=(id,capability,agent)=>({id,source:'fixture:'+id,capability,input:fixture(agent)})
const request=j=>propose(owner,tenant,j)
const accept=p=>approve(review,tenant,p)
const spend=async()=>Number((await first("SELECT used FROM hrb_decision.budget WHERE tenant='lab-a'")).used)
const counts=async()=>first(`SELECT (SELECT count(*) FROM hrb_decision.decision)::int decisions,
 (SELECT count(*) FROM hrb_decision.journal)::int journal,(SELECT count(*) FROM hrb_decision.schedule)::int schedule,
 (SELECT count(*) FROM hrb_decision.movement)::int movement,(SELECT count(*) FROM hrb_decision.bid)::int bids`)
const version=await first('SHOW server_version')
const src=p=>readFileSync(new URL(p,import.meta.url),'utf8')
try{
 assert.equal((await first("SELECT to_regnamespace('hrb_decision') as prior")).prior,null)
 await admin.query(src('schema.sql'))
 await admin.query(`CREATE ROLE approval_owner LOGIN; CREATE ROLE approval_reviewer LOGIN; CREATE ROLE approval_other LOGIN;
 GRANT USAGE ON SCHEMA hrb_decision TO approval_owner,approval_reviewer,approval_other;
 GRANT SELECT ON ALL TABLES IN SCHEMA hrb_decision TO approval_owner,approval_reviewer,approval_other;
 GRANT INSERT ON hrb_decision.proposal TO approval_owner;
 GRANT INSERT ON hrb_decision.decision,hrb_decision.bid,hrb_decision.payroll,hrb_decision.journal,hrb_decision.schedule,hrb_decision.movement TO approval_reviewer;
 GRANT UPDATE(used) ON hrb_decision.budget TO approval_reviewer;
 GRANT UPDATE(qty) ON hrb_decision.stock TO approval_reviewer;
 INSERT INTO hrb_decision.member VALUES('lab-a','approval_owner','owner',true),('lab-a','approval_reviewer','approver',true),('lab-b','approval_other','approver',true);
 INSERT INTO hrb_decision.budget(tenant,ceiling) VALUES('lab-a',222250),('lab-b',0);
 INSERT INTO hrb_decision.stock VALUES('lab-a','R',100),('lab-a','S',100),('lab-a','finished',10)`)
 const bid=job('quotes',18,'spare-parts-procurement'),pay=job('payroll',19,'hr'),batch=job('batch',21,'manufacturing'),plan=job('plan',28,'coordinator')
 // Change the planned use in a detached fixture to verify a real consumption variance.
 batch.input.recipe[0].unitQty=1
 const [q,p,b,s]=await Promise.all([bid,pay,batch,plan].map(request))
 await test('four proposals have zero operational effects',async()=>{
   assert.deepEqual(await counts(),{decisions:0,journal:0,schedule:0,movement:0,bids:0})
   assert.equal(await spend(),0)
 })
 await test('verified database identity rejects owner self-approval, forged actor, other tenant and altered digest',async()=>{
   await assert.rejects(approve(owner,tenant,{...p,reviewer:'approval_reviewer'}),/UNVERIFIED_ROLE/)
   await assert.rejects(propose(review,tenant,{...bid,owner:true}),/UNVERIFIED_ROLE/)
   await assert.rejects(approve(other,tenant,p),/UNVERIFIED_ROLE/)
   await assert.rejects(approve(other,'lab-b',p),/PROPOSAL_MISMATCH/)
   await assert.rejects(accept({...p,digest:'f'.repeat(64)}),/PROPOSAL_MISMATCH/)
   await assert.rejects(request({...bid,input:{...bid.input,tenantId:'lab-b'}}),/ISOLATED_INPUT_REQUIRED/)
   await assert.rejects(request({...bid,input:{...bid.input,synthetic:false}}),/ISOLATED_INPUT_REQUIRED/)
 })
 await test('revoked maker invalidates pending approval',async()=>{
   await rows("UPDATE hrb_decision.member SET active=false WHERE role='owner'")
   await assert.rejects(accept(q),/OWNER_REVOKED/)
   await rows("UPDATE hrb_decision.member SET active=true WHERE role='owner'")
 })
 await test('duplicate proposal and conflicting retry',async()=>{
   assert.equal((await request(bid)).digest,q.digest)
   await assert.rejects(request({...bid,source:'new'}),/REPLAY_CONFLICT/)
 })
 await test('18 reject expired, duplicated and incomplete offers',async()=>{
   for(const kind of ['expired','duplicate','short']){
    const x=structuredClone(bid)
    if(kind==='expired')x.input.offers[0].expires='2026-12-01'
    if(kind==='short')x.input.offers.pop()
    if(kind==='duplicate')x.input.offers[1].supplier=x.input.offers[0].supplier
    await assert.rejects(request(x),/UNVERIFIED_OFFER|INVALID_ROW_COUNT|DUPLICATE/)
   }
 })
 await test('18 concurrent approval races write exactly one decision, three bids, one winner',async()=>{
   const events=await Promise.all([accept(q),accept(q),accept(q)])
   assert.equal(events.filter(x=>!x.replayed).length,1)
   const offers=await rows('SELECT source,issued::text,amount::int,selected FROM hrb_decision.bid ORDER BY amount')
   assert.deepEqual(offers.map(x=>x.amount),[125,130,135])
   assert.deepEqual(offers.map(x=>x.selected),[true,false,false])
   assert.ok(offers.every(o=>o.source&&o.issued==='2026-12-17'))
   assert.equal(await spend(),125)
 })
 await test('21 rollback after first stock mutation when second stock snapshot is stale',async()=>{
   const stale=job('stale',21,'manufacturing')
   stale.input.recipe[1].stock=99
   const t=await request(stale)
   await assert.rejects(accept(t),/STALE_STOCK/)
   assert.equal((await first("SELECT qty::int FROM hrb_decision.stock WHERE sku='R'")).qty,100)
   assert.equal((await counts()).movement,0)
   assert.equal((await counts()).decisions,1)
   assert.equal(await spend(),125)
 })
 await test('21 issue two ingredients, book finished goods, persist variances',async()=>{
   await accept(b)
   assert.equal((await accept(b)).replayed,true)
   const m=await rows('SELECT sku,qty::int,delta::int,variance::int FROM hrb_decision.stock JOIN hrb_decision.movement USING(tenant,sku) ORDER BY sku COLLATE "C"')
   assert.deepEqual(m.map(v=>[v.sku,v.qty,v.delta,v.variance]),[['R',98,-2,1],['S',99,-1,0],['finished',11,1,0]])
   assert.equal(await spend(),250)
 })
 await test('21 quantify excess over planned use, preserve standard component and finished stock',async()=>{
   const reasons=await rows('SELECT sku,explanation FROM hrb_decision.movement ORDER BY sku COLLATE "C"')
   assert.deepEqual(reasons.map(x=>x.explanation),['ISSUED_ABOVE_RECIPE','AS_PLANNED','FINISHED_GOODS'])
 })
 await test('32 reject one halala beyond ceiling without postings',async()=>{
   const overflow=job('over',19,'hr')
   overflow.input.people[0].allowance++
   await assert.rejects(accept(await request(overflow)),/BUDGET_EXCEEDED/)
   assert.equal((await counts()).journal,0)
   assert.equal(await spend(),250)
 })
 await test('19 gross payroll, withheld and net posted in balance exactly at ceiling',async()=>{
   await accept(p)
   const gross=await first('SELECT base::int,gross::int,withheld::int,net::int FROM hrb_decision.payroll')
   assert.deepEqual(gross,{base:220000,gross:222000,withheld:1000,net:221000})
   const entry=await first('SELECT sum(debit)::int debit,sum(credit)::int credit FROM hrb_decision.journal')
   assert.deepEqual(entry,{debit:222000,credit:222000})
   assert.equal(await spend(),222250)
   assert.equal((await accept(p)).replayed,true)
 })
 await test('19 duplicate employee-period under new request rolls back budget and journal',async()=>{
   await rows("UPDATE hrb_decision.budget SET ceiling=500000 WHERE tenant='lab-a'")
   const t=await request(job('dup',19,'hr'))
   await assert.rejects(accept(t),e=>e.code==='23505')
   assert.equal(await spend(),222250)
   assert.equal((await counts()).journal,3)
   await rows("UPDATE hrb_decision.budget SET ceiling=222250 WHERE tenant='lab-a'")
 })
 await test('28 approve 28 slots once with resource and dependency checks, no dispatch',async()=>{
   assert.equal((await counts()).schedule,0)
   assert.equal((await accept(s)).externalDispatch,false)
   const slots=(await rows('SELECT plan FROM hrb_decision.schedule')).map(r=>r.plan)
   assert.equal(slots.length,28)
   for(const t of slots){
    for(const dep of plan.input.tasks.find(x=>x.id===t.id).requires)assert.ok(slots.find(s=>s.id===dep).end<=t.start)
    for(const y of slots)if(t.id!==y.id&&(t.resource===y.resource||t.agent===y.agent))assert.ok(t.end<=y.start||y.end<=t.start)
   }
   assert.equal((await accept(s)).replayed,true)
 })
 await test('32 all four decisions have authorized source, impact, cost and immutable trace; cross-tenant reads denied',async()=>{
   assert.deepEqual(await counts(),{decisions:4,journal:3,schedule:28,movement:3,bids:3})
   assert.equal((await first("SELECT count(*)::int n FROM hrb_decision.decision d JOIN hrb_decision.proposal p USING(tenant,id,digest) WHERE d.maker<>d.reviewer AND d.source<>'' AND d.impact->>'externalDispatch'='false' AND d.tenant='lab-a' AND d.cost>=0")).n,4)
   await assert.rejects(owner.query('DELETE FROM hrb_decision.decision'),e=>e.code==='42501')
   const conn=await other.connect()
   try {await conn.query("SET hrb.approval_tenant='lab-a'");assert.equal((await conn.query('SELECT * FROM hrb_decision.decision')).rowCount,0)} finally {conn.release()}
 })
 const decisions=await rows('SELECT tenant,id,maker,reviewer,digest,source,capability,cost::int,currency,approved_at,impact FROM hrb_decision.decision ORDER BY capability')
 const evidence=decisions.map(({impact,...d})=>({...d,impact_sha256:sha(impact),external_dispatch:impact.externalDispatch}))
 const files=Object.fromEntries(['approve.mjs','schema.sql','lab.mjs','../sectors/index.mjs','../sectors/fixtures.mjs','../sectors/commerce.mjs','../sectors/field.mjs','../sectors/operations.mjs','../sectors/knowledge.json','../sectors/primitives.mjs'].map(p=>[p,sha(src(p))]))
 console.log(JSON.stringify({scope:'EPHEMERAL_LOCAL_POSTGRESQL',time:new Date().toISOString(),synthetic:true,external_dispatches:0,production_writes:0,postgres:version.server_version,
  passed:checks.length,failed:0,skipped:0,checks,capabilities:[18,19,21,28,32],decisions:evidence,counts:await counts(),budget:{currency:'SAR',unit:'halala',ceiling:222250,used:await spend()},
  payroll:await rows('SELECT employee,period,base,gross,withheld,net FROM hrb_decision.payroll'),
  journal:await rows('SELECT employee,account,debit,credit FROM hrb_decision.journal ORDER BY account'),
  movements:await rows('SELECT sku,before_qty,delta,after_qty,variance,explanation FROM hrb_decision.movement ORDER BY sku'),
  offers:await rows('SELECT supplier,document,issued::text,source,amount,selected FROM hrb_decision.bid ORDER BY amount'),files},null,2))
} finally {await Promise.all([admin,owner,review,other].map(p=>p.end()))}
