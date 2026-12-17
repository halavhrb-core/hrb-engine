// Read-only n8n public API exporter. Only project-filtered table metadata and
// the rows of the four or five exact table names are requested. Never follows redirects.
import {createHash} from 'node:crypto'
import {mkdirSync,openSync,closeSync,writeFileSync,fsyncSync,readFileSync,unlinkSync,rmdirSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

export const names=Object.freeze(['HRB_Development_Log','HRB_Dev_Proof','HRB_Dev_Docs','HRB_Dev_Runs'])
const check=(ok,code)=>{if(!ok)throw Error(code)}
const key=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(x)
const sha=x=>createHash('sha256').update(typeof x==='string'?x:JSON.stringify(x)).digest('hex')
const stamp=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))
const exact=(a,b)=>a.length===b.length && a.every(k=>b.includes(k))
const system=['id','createdAt','updatedAt']

function validateSchema(t){
 check(Array.isArray(t.columns)&&t.columns.length>0&&stamp(t.createdAt)&&stamp(t.updatedAt),'TABLE_METADATA_MISSING')
 const names=t.columns.map(c=>c.name)
 check(new Set(names).size===names.length&&t.columns.every(c=>key(c.id)&&stamp(c.createdAt)&&stamp(c.updatedAt)
   &&Number.isSafeInteger(c.index)&&/^[a-zA-Z][\w]*$/.test(c.name)&&![...system,'constructor','prototype'].includes(c.name)
   &&['number','boolean','date','string'].includes(c.type)),'UNSUPPORTED_SCHEMA')
}
function validateRows(table,rows,reverse){
 const fields=[...system,...table.columns.map(c=>c.name)]
 let prev=reverse?Infinity:0
 check(rows.length>0,'EMPTY_TARGET_TABLE')
 for(const r of rows){
   check(r&&Number.isSafeInteger(r.id)&&r.id>0&&(reverse?r.id<prev:r.id>prev),'DUPLICATE_OR_UNSORTED_ID')
   prev=r.id
   check(exact(Object.keys(r),fields)&&stamp(r.createdAt)&&stamp(r.updatedAt),'INCOMPLETE_FIELDS')
   for(const c of table.columns){
    const v=r[c.name]
    if(v===null)continue
    check(c.type==='date'?stamp(v):typeof v===c.type,'FIELD_TYPE')
    if(c.type==='number')check(Number.isFinite(v)&&(!Number.isInteger(v)||Number.isSafeInteger(v)),'NUMBER_PRECISION')
   }
 }
}
function configuration(env){
 const origin=env.HRB_N8N_SOURCE_ORIGIN
 let url
 try{url=new URL(origin)}catch{throw Error('SOURCE_ORIGIN_REQUIRED')}
 check(origin===url.origin&&url.hostname&&!url.username&&!url.password&&
   (url.protocol==='https:'||(url.protocol==='http:'&&['127.0.0.1','[::1]'].includes(url.hostname))),'SOURCE_ORIGIN_REJECTED')
 const projectId=env.HRB_N8N_SOURCE_PROJECT
 const token=env.HRB_N8N_SOURCE_TOKEN
 check(key(projectId)&&typeof token==='string'&&/^[!-~]{24,8192}$/.test(token),'SCOPED_CREDENTIALS_REQUIRED')
 check([undefined,'true','false'].includes(env.HRB_N8N_INCLUDE_PARITY),'INVALID_PARITY_FLAG')
 const selected=env.HRB_N8N_INCLUDE_PARITY==='true'?[...names,'HRB_Release_Parity']:names
 let counts=null
 if(env.HRB_N8N_SOURCE_COUNTS){
  try{counts=JSON.parse(env.HRB_N8N_SOURCE_COUNTS)}catch{throw Error('INVALID_COUNTS')}
  check(counts&&exact(Object.keys(counts),selected)&&selected.every(n=>Number.isSafeInteger(counts[n])&&counts[n]>0),'INVALID_COUNTS')
 }
 return {origin,projectId,token,counts,selected}
}

export async function snapshot(env,transport=fetch){
 const {origin,projectId,token,counts,selected}=configuration(env)
 const started=new Date().toISOString()
 let requests=0
 const get=async(path,params={})=>{
  const url=new URL(origin+'/api/v1/data-tables'+path)
  url.search=new URLSearchParams(params).toString()
  requests++
  let response
  try{
   response=await transport(url.href,{method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000),
     headers:{'X-N8N-API-KEY':token,Accept:'application/json'}})
  }catch{throw Error('SOURCE_TRANSPORT_FAILED')}
  check(response.status===200&&!response.redirected,'SOURCE_HTTP_'+response.status)
  check(/^application\/json\b/i.test(response.headers.get('content-type')||''),'SOURCE_CONTENT_TYPE')
  let payload
  try{payload=await response.json()}catch{throw Error('SOURCE_JSON_INVALID')}
  check(!JSON.stringify(payload).includes(token),'CREDENTIAL_ECHO')
  return payload
 }
 async function pages(path,params,limit){
  const seen=new Set(),data=[]
  let cursor=null,n=0
  do{
   const page=await get(path,{...params,...(cursor?{cursor}:{limit})})
   n++
   check(Array.isArray(page?.data)&&page.data.length<=limit&&Object.hasOwn(page,'nextCursor'),'INVALID_PAGE')
   if(page.nextCursor!==null){
    check(typeof page.nextCursor==='string'&&page.nextCursor.length>0&&page.nextCursor.length<8192&&
      !seen.has(page.nextCursor)&&page.data.length===limit,'INVALID_CURSOR_OR_SHORT_PAGE')
    seen.add(page.nextCursor)
   }
   check(n===1||page.data.length>0,'EMPTY_CURSOR_PAGE')
   data.push(...page.data)
   cursor=page.nextCursor
  }while(cursor!==null)
  return {data,n}
 }
 async function descriptor(name){
  // n8n name filters are substring matches. Only the exact match is read.
  const {data}=await pages('',{filter:JSON.stringify({projectId,name}),sortBy:'name:asc'},100)
  check(data.every(t=>t.projectId===projectId),'PROJECT_SCOPE_MISMATCH')
  const matches=data.filter(t=>t.name===name)
  check(matches.length===1&&key(matches[0].id),'REQUIRED_TABLE_NOT_UNIQUE')
  const t=await get('/'+matches[0].id)
  check(t.id===matches[0].id&&t.name===name&&t.projectId===projectId,'TABLE_SCOPE_MISMATCH')
  validateSchema(t)
  check(new Set(t.columns.map(c=>c.index)).size===t.columns.length,'AMBIGUOUS_COLUMN_ORDER')
  t.columns.sort((a,b)=>a.index-b.index)
  return t
 }
 const tables=[],evidence={}
 for(const name of selected){
  const table=await descriptor(name)
  check(!tables.some(t=>t.id===table.id),'DUPLICATE_TABLE')
  const first=await pages('/'+table.id+'/rows',{sortBy:'id:asc'},100)
  validateRows(table,first.data,false)
  check(!counts||counts[name]===first.data.length,'RECONCILIATION_FAILED')
  tables.push({...table,rows:first.data})
  evidence[name]={rows:first.data.length,firstPages:first.n,rows_sha256:sha(first.data),columns_sha256:sha(table.columns)}
 }
 // Independent reverse traversal with a different page size detects drift,
 // silent early termination, dropped pages and changes with a stable row count.
 for(const table of tables){
  const second=await pages('/'+table.id+'/rows',{sortBy:'id:desc'},67)
  validateRows(table,second.data,true)
  const after=await descriptor(table.name)
  check(table.id===after.id&&table.updatedAt===after.updatedAt&&sha(table.columns)===sha(after.columns)&&
    sha(second.data.reverse())===evidence[table.name].rows_sha256,'INCONSISTENT_SNAPSHOT')
  evidence[table.name].reversePages=second.n
 }
 const text=JSON.stringify(tables)+'\n'
 const receipt={mode:'READ_ONLY',started,completed:new Date().toISOString(),source_sha256:sha([origin,projectId]),
   expected_counts_checked:Boolean(counts),requests,tables:evidence,tables_file_sha256:sha(text),
   preservation:'Exact API metadata, columns, original row IDs, timestamps and typed fields. Destination system fields are reassigned by n8n.'}
 return {tables,receipt}
}

export function persist(dir,{tables,receipt}){
 const text=JSON.stringify(tables)+'\n'
 check(sha(text)===receipt.tables_file_sha256,'ARCHIVE_CHANGED')
 mkdirSync(dir,{mode:0o700})
 const made=[]
 try{
  for(const [file,data] of [['tables.json',text],['export-receipt.json',JSON.stringify(receipt,null,2)+'\n']]){
   const path=join(dir,file),fd=openSync(path,'wx',0o600)
   made.push(path)
   try{writeFileSync(fd,data);fsyncSync(fd)}finally{closeSync(fd)}
   check(readFileSync(path,'utf8')===data,'LOCAL_READBACK_FAILED')
  }
 }catch(e){
  for(const path of made)unlinkSync(path)
  rmdirSync(dir)
  throw e
 }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  check(process.argv.length===3&&process.argv[2],'NEW_OUTPUT_DIRECTORY_REQUIRED')
  const copy=await snapshot(process.env)
  persist(process.argv[2],copy)
  console.log(JSON.stringify(copy.receipt))
 }catch(e){
  const reason=e.code==='EEXIST'?'TARGET_EXISTS':/^[A-Z_0-9]+$/.test(e.message)?e.message:'EXPORT_FAILED'
  console.error(JSON.stringify({status:'BLOCKED',reason}))
  process.exitCode=1
 }
}
