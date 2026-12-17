import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {prepare,restore} from './migrate.mjs'
const names=['HRB_Development_Log','HRB_Dev_Proof','HRB_Dev_Docs','HRB_Dev_Runs']
const source=names.map(name=>({name,columns:[{name:'ticket',type:'string'}],rows:[{id:13,ticket:'B'},{id:2,ticket:'A'}]}))
const audit={name:'synthetic',settings:{timezone:'Asia/Riyadh'},connections:{},nodes:names.map((name,i)=>({id:'n'+i,type:'n8n-nodes-base.dataTable',parameters:{dataTableId:{value:'old',cachedResultName:name}}}))}
const flows=JSON.parse(readFileSync(new URL('../../integrations/n8n/workflows/hrb-private-agents-and-runtime.json',import.meta.url)))
const plan=prepare(source,audit,flows)
const env={HRB_N8N_EMPTY_PROJECT:'isolated',HRB_N8N_IMPORT_SHA256:plan.sha256,N8N_API_KEY:randomUUID(),
 HRB_EXECUTOR_TOKEN:randomUUID(),HRB_DAILY_N8N_TOKEN:randomUUID(),HRB_OWNER_EXECUTION_N8N_TOKEN:randomUUID()}
test('incomplete archive and changed inputs fail closed',async()=>{
 assert.throws(()=>prepare(source.slice(1),audit,flows),/FOUR_EXPORTS/)
 const modified=structuredClone(plan)
 modified.tables[1].rows=[]
 await assert.rejects(restore(modified,env),/SOURCE_HASH/)
 await assert.rejects(restore(plan,{...env,HRB_EXECUTOR_TOKEN:null}),/CREDENTIAL_BINDINGS/)
})
test('active project never receives writes',async()=>{
 await assert.rejects(restore(plan,env,async(_,r)=>{
   assert.equal(r.method,'GET')
   return Response.json({data:[{active:true}]})
 }),/TARGET_NOT_EMPTY/)
})
test('disposable API contract restores four ordered tables and inactive workflows, no plaintext in receipt',async()=>{
 const stored={},workflows={}
 const receipt=await restore(plan,env,async(raw,r)=>{
  assert.equal(r.redirect,'error')
  const url=new URL(raw)
  assert.equal(url.origin,'http://127.0.0.1:5678')
  const [, , , kind,id,sub]=url.pathname.split('/')
  const body=r.body?JSON.parse(r.body):null
  if(r.method==='GET'&&!id)return Response.json({data:[]})
  if(kind==='data-tables'&&!sub)return Response.json({...body,id:'fresh_'+body.name})
  if(sub==='rows'){
    if(body){
      assert.equal(body.data[0].ticket,'A')
      stored[id]=body.data.map((row,i)=>({...row,id:i+1}))
      return Response.json({count:2})
    }
    return Response.json({data:stored[id]})
  }
  if(kind==='credentials')return Response.json({id:randomUUID(),name:body.name,type:body.type})
  if(kind==='workflows'){
   if(id)return Response.json(workflows[id])
   const key=randomUUID()
   workflows[key]={...body,id:key,active:false}
   return Response.json(workflows[key])
  }
  throw Error('unknown request')
 })
 assert.equal(receipt.credentialsBound,3)
 assert.equal(receipt.active,0)
 assert.equal(receipt.workflows.length,4)
 for(const key of Object.values(env).slice(2))assert(!JSON.stringify([receipt,workflows]).includes(key))
 assert(Object.values(workflows).at(-1).nodes.every(n=>n.parameters.dataTableId.value.startsWith('fresh_')))
})

test('archived local closure placeholders bind to the same four exact names',()=>{
 const copy=structuredClone(audit)
 for(const node of copy.nodes)node.parameters.dataTableId={__rl:true,mode:'id',value:'LOCAL_'+node.parameters.dataTableId.cachedResultName}
 const plan=prepare(source,copy,flows)
 assert.deepEqual(plan.workflows.at(-1).nodes.map(n=>n.parameters.dataTableId.cachedResultName),names)
 copy.nodes[0].parameters.dataTableId.cachedResultName=names[1]
 assert.throws(()=>prepare(source,copy,flows),/AMBIGUOUS_TABLE/)
})

test('parity restores the evidence date independently of n8n-generated metadata',()=>{
 const name='HRB_Release_Parity'
 const w=structuredClone(audit)
 w.nodes.push({id:'p',type:'n8n-nodes-base.dataTable',parameters:{dataTableId:{mode:'id',value:'LOCAL_'+name}}})
 const t={name,columns:[{name:'app',type:'string'}],rows:[{id:1,app:'office',createdAt:'2026-01-10T00:00:00Z'}]}
 assert.throws(()=>prepare(source,w,flows),/FIVE_EXPORTS_REQUIRED/)
 const all=[...source,t]
 const copy=prepare(all,w,flows)
 assert.equal(copy.tables.at(-1).rows[0].sourceCreatedAt,t.rows[0].createdAt)
 assert(!Object.hasOwn(t.rows[0],'sourceCreatedAt'))
 assert.throws(()=>prepare(all,audit,flows),/FOUR_EXPORTS_REQUIRED/)
 t.rows[0].sourceCreatedAt='overridden'
 assert.throws(()=>prepare(all,w,flows),/PARITY_SOURCE_DATE/)
 delete t.rows[0].sourceCreatedAt
 t.rows[0].createdAt='invalid'
 assert.throws(()=>prepare(all,w,flows),/PARITY_SOURCE_DATE/)
})
