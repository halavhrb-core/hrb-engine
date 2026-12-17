import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {createHash} from 'node:crypto'
import {once} from 'node:events'
import {prepare,restore} from '../transport/migrate.mjs'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {execFileSync} from 'node:child_process'
const root=process.env.HRB_EVIDENCE_DIR,dest=process.env.HRB_AUDIT_RESULT
const parity=process.env.HRB_REPLAY_PARITY==='1'
const base='http://127.0.0.1:15790'
const projectId=execFileSync('psql',['-Atc',"select id from project where type='personal'"]).toString().trim()
if(!projectId||process.env.PGPORT!=='54929'||process.env.PGDATABASE!=='n8n_sandbox')throw Error('NOT_DISPOSABLE')
const api=async (path,body,cookie='')=>{
  const response=await fetch(base+'/rest/'+path,{method:body?'POST':'GET',redirect:'error',headers:{Cookie:cookie,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined})
  if(!response.ok)throw Error(path+' '+response.status)
  return {cookie:response.headers.get('set-cookie')?.split(';')[0],data:(await response.json()).data}
}
// The four static GET responses came from the reviewed v15 isolated preview.
// Check exact fingerprints before importing anything into n8n.
const projection=isolatedEvents(readFileSync(root+'/r2/n8n/tables.json'))
const pinned={
  "closure-fixed.json": "112ac555dcdea78d5e00e7efc7c9108668e6996f95f834676e20b474c6372c91",
  "r2/office/index.html": "ed1557de346e2595919d5660eb4a9d33c3cd279108b765e59f683bbce72ce320",
  "r2/office/manifest.webmanifest": "4bed9e9a1ce0d056283d87de2dbff8e1f3953f5ff5e4cdc02109343f766aadfe",
  "r2/office/office-services.mjs": "f223f9e0af542ce0f325dc75362a2b24ed06b8c8cf69a14ada640def4accb1ac",
  "r2/office/version": "e9841d66281414298a5b8cd19a189796e123cf15723e32937099ee1b038fef3b"
}
if(parity)Object.assign(pinned,{
  "r2/closure30.json": "2131663bd1915651b8d76fe4b40e1506ebf56431a880a12c48a6b4fd0f22a4b3",
  "r2/parity/office/release": "1f25af11f44c25c851e6cbea9825d0d4c95c12c956513f5616782e72bb756e74",
  "r2/parity/ledger/release": "d559a76fac6cabb10ac170d288008ba6c53db447281c248775efbcac94105db5",
  "r2/parity/ledger/ledger.mjs": "6d446d7baf1eb34b53223f757838a6b9c560b54f6288f91ff840dfe2dfa1c25c"
})
const bytes=new Map()
for(const [file,pin] of Object.entries(pinned)){
 const value=readFileSync(root+'/'+file)
 assert.equal(createHash('sha256').update(value).digest('hex'),pin,file)
 bytes.set(file,value)
}
const paths={'/':['index.html','text/html'],'/manifest.webmanifest':['manifest.webmanifest','application/json'],'/office-services.mjs':['office-services.mjs','text/javascript'],'/api/version':['version','application/json']}
async function serve(port,routes,dir,bearer){
 const server=createServer((req,res)=>{
  if(req.method!=='GET'||!Object.hasOwn(routes,req.url))return res.writeHead(404).end()
  if(bearer&&req.headers.authorization!=='Bearer '+bearer){
   return res.writeHead(401,{'Content-Type':'application/json','Cache-Control':'no-store','WWW-Authenticate':'Bearer'}).end(JSON.stringify({error:'AUTH_REQUIRED'}))
  }
  const [file,type]=routes[req.url]
  res.writeHead(200,{'Content-Type':type+'; charset=utf-8'}).end(bytes.get(file.includes('/')?file:dir+file))
 })
 server.listen(port,'127.0.0.1')
 await once(server,'listening')
 server.unref()
 return server
}
if(parity)paths['/api/release']=['r2/parity/office/release','application/json']
const server=await serve(4279,paths,'r2/office/')
const routes={'/api/release':['release','application/json'],'/ledger.mjs':['ledger.mjs','text/javascript']}
const secret=randomUUID()
const ledger=parity?await serve(4280,routes,'r2/parity/ledger/',secret):null
const gate={guest_denied:0,invalid_denied:0,authorized_hashes:0}
if(parity)for(const [path,[file]] of Object.entries(routes)){
 const url='http://127.0.0.1:4280'+path
 for(const [name,headers] of [['guest_denied',{}],['invalid_denied',{Authorization:'Bearer '+randomUUID()}]]){
  const r=await fetch(url,{redirect:'error',headers})
  assert.equal(r.status,401)
  assert.deepEqual(await r.json(),{error:'AUTH_REQUIRED'})
  gate[name]++
 }
 const r=await fetch(url,{redirect:'error',headers:{Authorization:'Bearer '+secret}})
 assert.equal(r.status,200)
 assert.equal(createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex'),pinned['r2/parity/ledger/'+file])
 gate.authorized_hashes++
}
const {cookie}=await api('owner/setup',{email:'owner@example.invalid',firstName:'Disposable',lastName:'Isolated',password:'T9p'+randomUUID()})
const need=['credential:create','workflow:create','workflow:list','workflow:read','dataTable:list','dataTable:read','dataTable:create','dataTableRow:read','dataTableRow:create']
const {data:scopes}=await api('api-keys/scopes',null,cookie)
const {data:key}=await api('api-keys',{label:'LocalTableRestore',scopes:scopes.filter(v=>need.includes(v)),expiresAt:Math.floor(Date.now()/1000)+180},cookie)


const tables=JSON.parse(readFileSync(root+(parity?'/r2/n8n/tables30.json':'/r2/n8n/tables.json')))
const audit=JSON.parse(readFileSync(root+(parity?'/r2/closure30.json':'/closure-fixed.json')))
const flows=JSON.parse(readFileSync('integrations/n8n/workflows/hrb-private-agents-and-runtime.json'))
const plan=prepare(tables,audit,flows)
assert.equal(plan.sha256,parity?'78a36b344fcdf61cf141e8720fae2a60650312acfdfbf59b5a74beb46116ef2d':'ef6ea8e16024ffcbc403e74ef2d46fa6e01e3bba0aa56e3d0dd76d6191a39fad')
const env={HRB_N8N_EMPTY_PROJECT:projectId,HRB_N8N_IMPORT_SHA256:plan.sha256,N8N_API_KEY:key.rawApiKey,HRB_DAILY_N8N_TOKEN:randomUUID(),HRB_OWNER_EXECUTION_N8N_TOKEN:randomUUID(),HRB_EXECUTOR_TOKEN:randomUUID()}
const wrapped=(url,opts)=>{
 assert.equal(new URL(url).origin,'http://127.0.0.1:5678')
 return fetch(url.replace('http://127.0.0.1:5678',base),opts)
}
const result=await restore(plan,env,wrapped)

const counts=Object.fromEntries(tables.map(t=>[t.name,t.rows.length]))
const dump={status:"READBACK_MATCH",scope:"isolated n8n 2.42.4",plan_sha256:plan.sha256,tables:counts,synthetic_rows:0,hashes:result.tableHash,workflows:result.workflows.length,active:result.active,credentials:result.credentialsBound,original_credentials_exported:0,metadata:"Source system fields archived. n8n regenerates system fields at destination."}
if(parity)dump.ledgerLocalGate=gate
import {writeFileSync} from 'node:fs'
writeFileSync(dest+'/migration.json',JSON.stringify(dump,null,2)+'\n')

console.log(JSON.stringify(dump))

const request=async(path)=>{
 const r=await fetch(base+'/api/v1/'+path,{redirect:'error',headers:{'X-N8N-API-KEY':key.rawApiKey}})
 assert(r.ok,path+' '+r.status)
 return r.json()
}
const list=(await request('data-tables?filter='+encodeURIComponent(JSON.stringify({projectId})))).data
const rows=async table=>(await request('data-tables/'+list.find(t=>t.name===table).id+'/rows?limit=100')).data
if(parity){
 const check=await rows('HRB_Release_Parity')
 assert.deepEqual(check.sort((a,b)=>a.id-b.id).map(x=>x.sourceCreatedAt),tables.at(-1).rows.map(x=>x.createdAt))
}
let runs=[]
async function runPair(expected){
for(let attempt=0; attempt<2; attempt++){
 const flowId=result.workflows.at(-1)
 const {data}=await api('workflows/'+flowId+'/run',{triggerToStartFrom:{name:audit.nodes[0].name}},cookie)
 const id=data.executionId
 assert.match(id,/^\d+$/)
 let latest
 for(let i=0;i<100;i++){
   await new Promise(res=>setTimeout(res,300))
   latest=(await rows('HRB_Dev_Runs')).find(r=>r.run===id)
   if(latest&&latest.state!=='started')break
 }
 assert(latest&&latest.state!=='started','RUN_NOT_FINISHED')
 const info=JSON.parse(latest.details)
 if(parity&&info.parityMatched!==2)console.error('OFFLINE_PARITY',info.parity?.map(({app,issues})=>[app,issues]))
 const projected={id,day:latest.day,origin:latest.origin,state:latest.state,changed:+latest.changed,total:+latest.total,passed:+latest.passed,pending:+latest.pending,technicalClose:info.technicalClose,matched:info.matched,checked:info.checked,docsMatched:info.docsMatched,published:info.publish,issues:info.issues}
 assert.equal(info.docsMatched,11);assert.equal(info.matched,1);assert.equal(+latest.passed,3)
 assert.equal(latest.origin,'manual');assert.equal(latest.state,parity?'offline-replayed':'audited')
 if(parity){
   assert.deepEqual([info.offlineReplay,info.liveMatched,info.allReleaseChecks,info.parityMatched],[true,0,false,2])
   projected.parity=info.parity.map(p=>({app:p.app,head:p.head,ok:p.ok,issues:p.issues}))
   projected.liveMatched=info.liveMatched
   assert(projected.parity.every(x=>x.ok&&x.issues.length===0))
 }
 assert.equal(+latest.changed,attempt===1?0:expected===0?11:2)
 assert.equal(info.technicalClose,expected);assert.equal(+latest.pending,11-expected);assert.equal(info.checked,11);assert.equal(info.publish,false)

 runs.push(projected)
}
}
await runPair(0)
const docs=await rows('HRB_Dev_Docs')
assert.equal(docs.length,13)
assert.equal((await rows('HRB_Development_Log')).length,22)
assert.equal((await rows('HRB_Dev_Proof')).length,3)
assert.equal((await rows('HRB_Dev_Runs')).length,8)
writeFileSync(dest+'/runs.json',JSON.stringify({scope:'two isolated manual executions on restored rows',runs,active:0,cloudExecutions:0,build:JSON.parse(readFileSync(root+'/r2/office/version')).build},null,2)+'\n')
import {isolatedEvents} from '../acceptance/project-office.mjs'
const logTable=list.find(t=>t.name==='HRB_Development_Log')
assert.equal((await rows(logTable.name)).length,22)
const res=await fetch(base+'/api/v1/data-tables/'+logTable.id+'/rows',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json','X-N8N-API-KEY':key.rawApiKey},body:JSON.stringify({data:projection.projected,returnType:'count'})})
assert.equal(res.status,200)
assert.equal((await rows(logTable.name)).length,28)
runs=[]
await runPair(2)
const checked=(await rows('HRB_Dev_Docs')).filter(d=>d.state==='closed').map(d=>({ticket:d.ticket,build:JSON.parse(d.verify).buildState})).sort((a,b)=>a.ticket.localeCompare(b.ticket))
assert.deepEqual(checked,[{ticket:'OFFICE-01',build:'verified-build'},{ticket:'OFFICE-14',build:parity?'prior-release':'different-build'}])
assert.equal((await rows('HRB_Dev_Proof')).length,3)
assert.equal((await rows('HRB_Dev_Docs')).length,13)
assert.equal((await rows('HRB_Dev_Runs')).length,10)
writeFileSync(dest+'/projection.json',JSON.stringify({projection,runs,checked,cloudWrites:0},null,2)+'\n')

server.close()
ledger?.close()
