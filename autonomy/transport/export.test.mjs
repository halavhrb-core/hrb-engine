import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {snapshot,names,persist} from './export.mjs'
const env={HRB_N8N_SOURCE_ORIGIN:'https://fixture.invalid',HRB_N8N_SOURCE_PROJECT:'pr',HRB_N8N_SOURCE_TOKEN:randomUUID()}
const now='2026-12-17T00:00:00.000Z',dates={createdAt:now,updatedAt:now}
const tables=names.map((name,i)=>({name,id:'id'+i,projectId:'pr',...dates,columns:[{id:'col'+i,index:0,name:'memo',type:'string',...dates}]}))
const mock=(alter=()=>{})=>async(raw,opts)=>{
 const u=new URL(raw)
 assert.equal(u.origin,env.HRB_N8N_SOURCE_ORIGIN)
 assert.equal(opts.method,'GET')
 assert.equal(opts.redirect,'error')
 assert.equal(opts.headers['X-N8N-API-KEY'],env.HRB_N8N_SOURCE_TOKEN)
 assert(!raw.includes(env.HRB_N8N_SOURCE_TOKEN))
 assert(u.pathname.startsWith('/api/v1/data-tables'))
 const [, , , , id,rows]=u.pathname.split('/')
 let reply
 if(!id){
  const filter=JSON.parse(u.searchParams.get('filter'))
  assert.equal(filter.projectId,'pr')
  reply={data:structuredClone(tables.filter(t=>t.name===filter.name)),nextCursor:null}
 }else if(!rows)reply=structuredClone(tables.find(t=>t.id===id))
 else{
   assert.equal(rows,'rows')
   const data=[{id:3,...dates,memo:null},{id:11,...dates,memo:'سجل\n١٢٣'}]
   reply={data:u.searchParams.get('sortBy')==='id:asc'?data:data.reverse(),nextCursor:null}
 }
 alter(reply,{u,id,rows})
 return Response.json(reply)
}
test('exact IDs, null, full text and timestamps retained without credential disclosure',async()=>{
 const {tables:copy,receipt}=await snapshot(env,mock())
 assert.deepEqual(copy.map(t=>t.name),names)
 assert.deepEqual(copy[0].rows.map(r=>r.id),[3,11])
 assert.equal(copy[0].rows[0].memo,null)
 assert.equal(copy[0].rows[1].memo,'سجل\n١٢٣')
 assert.equal(copy[0].rows[1].updatedAt,now)
 assert(!JSON.stringify([copy,receipt]).includes(env.HRB_N8N_SOURCE_TOKEN))
 copy[0].rows.pop()
 assert.throws(()=>persist(undefined,{tables:copy,receipt}),/ARCHIVE_CHANGED/)
})
test('credential, unsafe endpoint, redirect, denied and partial responses fail closed',async()=>{
 for(const origin of ['http://untrusted.invalid','https://user:pass@fixture.invalid','https://fixture.invalid/?a','https://fixture.invalid/path'])
   await assert.rejects(snapshot({...env,HRB_N8N_SOURCE_ORIGIN:origin},mock()),/SOURCE_ORIGIN/)
 await assert.rejects(snapshot({...env,HRB_N8N_SOURCE_TOKEN:''},mock()),/CREDENTIALS_REQUIRED/)
 for(const status of [301,302,401,403,404,206,500])
   await assert.rejects(snapshot(env,async()=>new Response('',{status})),/SOURCE_HTTP/)
})
test('missing or mismatched project and table names never fetch unrelated rows',async()=>{
 for(const mutate of [r=>r.data=[],r=>r.data[0].projectId='other',r=>r.data[0].name+='-backup',r=>r.data.push(r.data[0])])
  await assert.rejects(snapshot(env,mock((r,{id})=>{if(!id)mutate(r)})),/PROJECT_SCOPE|REQUIRED_TABLE/)
})
test('reject missing columns, duplicate IDs, truncated pages, drift, hidden counts and key reflection',async()=>{
 for(const mutate of [
  r=>delete r.data[0].memo,r=>r.data[1].id=r.data[0].id,r=>delete r.nextCursor,r=>r.nextCursor='bad',
  (r,u)=>{if(u.searchParams.get('sortBy')==='id:desc')r.data[0].memo='drift'},
  (r,u)=>{if(u.searchParams.get('sortBy')==='id:asc')r.data.pop()},
  r=>r.data[0].memo=env.HRB_N8N_SOURCE_TOKEN,
 ])await assert.rejects(snapshot(env,mock((r,{rows,u})=>{if(rows)mutate(r,u)})),/INCOMPLETE_FIELDS|DUPLICATE_OR_UNSORTED_ID|INVALID_PAGE|INVALID_CURSOR|INCONSISTENT_SNAPSHOT|CREDENTIAL_ECHO/)
 await assert.rejects(snapshot({...env,HRB_N8N_SOURCE_COUNTS:JSON.stringify(Object.fromEntries(names.map(n=>[n,3])))},mock()),/RECONCILIATION_FAILED/)
})

test('only explicit parity mode accepts the additional table',async()=>{
 const config={...env,HRB_N8N_INCLUDE_PARITY:'true'}
 await assert.rejects(snapshot(config,mock()),/REQUIRED_TABLE_NOT_UNIQUE/)
 await assert.rejects(snapshot({...env,HRB_N8N_INCLUDE_PARITY:'other'},mock()),/INVALID_PARITY_FLAG/)
 tables.push({...tables[0],id:'fifth',name:'HRB_Release_Parity'})
 try{
  const result=await snapshot(config,mock())
  assert.deepEqual(result.tables.map(t=>t.name),[...names,'HRB_Release_Parity'])
  assert.equal((await snapshot(env,mock())).tables.length,4)
 }finally{tables.pop()}
})
