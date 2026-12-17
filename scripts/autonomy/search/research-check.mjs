import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {TOPICS,parseTsv,research} from '../../../shared/private-work-agents.mjs'
import {snapshot,digest} from '../../../server/_core/localSearch.mjs'
import {localConnector} from './corpus.mjs'
const url=new URL(process.env.DATABASE_URL)
assert.equal(url.hostname,'127.0.0.1')
assert.equal(url.pathname,'/hrb_search_test')
const pg=createRequire(import.meta.url)('pg')
const pool=new pg.Pool({connectionString:url.href})
const scope={tenantId:'local-qa',agentId:'market-research'}
const file=name=>readFileSync(new URL(name,import.meta.url),'utf8')
const documents=JSON.parse(file('corpus.json'))
let calls=0
globalThis.fetch=()=>{calls++;throw Error('OUTBOUND_DISABLED')}
const results=[],cases=[]
const check=async(label,run)=>{await run();cases.push(label)}
try{
 const lookup=localConnector(pool,scope)
 const expires=Date.now()+86400000
 const no=async(t='tax',conn=lookup,s=scope)=>{const r=await research(t,conn,s);assert.equal(r.verified,false);assert.deepEqual(r.results,[]);return r.status}
 await check('missing approval',()=>no())
 for(const topic of Object.keys(TOPICS)){
  const doc=snapshot(topic),fixture=documents.find(x=>x.topic===topic)
  assert.equal(digest(fixture.body),doc.sha256)
  const q=await pool.query('select hrb_search_import($1,1,$2::jsonb,$3,$4::bigint) AS receipt',
     [scope.tenantId,doc,doc.sha256,expires])
  assert.equal(q.rows[0].receipt.verified,true)
  const r=await research(topic,lookup,scope)
  assert.equal(r.status,'VERIFIED_LOCAL',topic)
  assert.equal(r.verified,true);assert.equal(r.externalVerified,false)
  assert.ok(r.results.length>0)
  assert.ok(r.results.every(x=>x.verified&&x.externalVerified===false&&x.sha256===doc.sha256&&fixture.body.includes(x.originalText)))
  assert.equal(new Set(r.results.map(x=>x.url)).size,r.results.length)
  results.push({topic,sha256:doc.sha256,returned:r.results.length,scope:doc.authority,version:r.results[0].version})
  await no(topic,lookup,{...scope,tenantId:'other-qa'})
  await no(topic,localConnector(pool,{...scope,tenantId:'other-qa'}),{...scope,tenantId:'other-qa'})
 }
 await check('full-text Arabic match inside original service rules',async()=>{
   const r=await research('labor',lookup,{...scope,query:'حماية الأجور'})
   assert.ok(r.verified&&r.results.some(x=>x.originalText.includes('الأجور')))
 })
 await check('unrelated query',()=>no('labor',lookup,{...scope,query:'خدمة غير موجودة 999888'}))
 await check('wrong agent',()=>no('tax',lookup,{...scope,agentId:'accounting'}))
 await check('reject paid transport',()=>no('tax',{...lookup,costMode:'PAID',search(){calls++}}))
 const fake=documents.find(x=>x.topic==='tax')
 await check('untrusted digest cannot replace a pin',()=>no('tax',localConnector(pool,scope,[{...fake,body:'altered',sha256:digest('altered')}])))
 await check('cross-document G4 contradiction',async()=>{
  const docs=['١٢٠','130'].map(rate=>({...fake,body:'رسوم المعاملة = '+rate}))
  assert.equal(await no('tax',localConnector(pool,scope,docs)),'G4_CONSISTENCY')
 })
 await check('identical snapshot deduplication',async()=>{
  const r=await research('tax',localConnector(pool,scope,[fake,fake]),scope)
  assert.deepEqual(r,await research('tax',lookup,scope))
 })
 await check('wrong body under a valid digest',async()=>{
  const forged={...lookup,search:async q=>({...await lookup.search(q),body:'wrong'})}
  assert.equal(await no('tax',forged),'HASH_MISMATCH')
 })
 await check('do not trust expired or revoked data',async()=>{
  await pool.query("UPDATE source_registry SET expires_at=1 WHERE tenant_id=$1 AND source_id='hrb-topic-tax'",[scope.tenantId]);await no()
  await pool.query("UPDATE source_registry SET status='REVOKED' WHERE tenant_id=$1 AND source_id='hrb-topic-investment'",[scope.tenantId]);await no('investment')
 })
 await check('G4 failure at source store',async()=>{
  await pool.query("UPDATE source_gate_results SET status='FAIL' WHERE tenant_id=$1 AND source_id='hrb-topic-accounting' AND gate_id='G4_CONSISTENCY'",[scope.tenantId])
  await no('accounting')
 })
 await check('physical TSV line 3 and no incomplete row',()=>{
  for(const separator of ['\n','\r\n','\r']){
   const input=['id\tcustomer\tkind\tamount\tdate\tdue','','bad\tmissing'].join(separator)
   assert.deepEqual(parseTsv(input),{rows:[],errors:['COLUMN_COUNT:3']})
   assert.deepEqual(parseTsv(input.replace('bad\tmissing','bad\tcustomer\tdebt\t\t2026-12-01\t')),{rows:[],errors:['MISSING_FIELD:3']})
  }
  assert.equal(parseTsv('id\tcustomer\tkind\tamount\tdate\tdue\n\nr1\t\tincome\t35\t2026-12-01\t').rows.length,1)
 })
 assert.equal(results.length,13);assert.equal(calls,0)
 const files=['corpus.mjs','corpus.json','research-check.mjs','schema.sql','../../../shared/private-work-agents.mjs','../../../server/_core/localSearch.mjs']
 console.log(JSON.stringify({status:'PASS',entrypoint:'research',mode:'NO_EXTRA_CHARGE',connection:'loopback PostgreSQL',
  scope:'HRB internal records with disposable QA approvals. No external portal verification.',results,
  successfulTopics:results.length,crossScopeRefusals:26,cases,externalCalls:calls,
  fileHashes:Object.fromEntries(files.map(f=>[f,digest(file(f))]))},null,2))
}finally{await pool.end()}
