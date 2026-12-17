// Restore into a dedicated, empty project on the loopback n8n instance only.
// No updates, deletion, activation, credential export or provider calls.
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'

const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex')
const coreNames=['HRB_Development_Log','HRB_Dev_Proof','HRB_Dev_Docs','HRB_Dev_Runs']
const secrets={
 'hrb-executor-outbound':'HRB_EXECUTOR_TOKEN',
 'hrb-daily-inbound':'HRB_DAILY_N8N_TOKEN',
 'hrb-batch-inbound':'HRB_OWNER_EXECUTION_N8N_TOKEN',
}
function need(condition,code){if(!condition)throw Error(code)}
function rows(table) {
  const columns=table.columns.map(c=>c.name)
  return [...table.rows].sort((a,b)=>a.id-b.id)
    .map(row=>Object.fromEntries(columns.map(k=>[k,row[k]??null])))
}
export function prepare(tables,audit,privateFlows) {
  const parity='HRB_Release_Parity'
  const includesParity=audit?.nodes?.some(n=>{
    const ref=n.parameters?.dataTableId
    return ref?.cachedResultName===parity||ref?.value==='LOCAL_'+parity
  })
  const names=includesParity?[...coreNames,parity]:coreNames
  need(Array.isArray(tables)&&tables.length===names.length&&names.every(n=>tables.some(t=>t.name===n)),
    includesParity?'FIVE_EXPORTS_REQUIRED':'FOUR_EXPORTS_REQUIRED')
  // n8n rewrites createdAt. An import must never renew evidence validity.
  if(includesParity){
    tables=structuredClone(tables)
    const t=tables.find(t=>t.name===parity)
    need(t.rows.length>0&&t.rows.every(r=>typeof r.createdAt==='string'&&Number.isFinite(Date.parse(r.createdAt))&&
      !Object.hasOwn(r,'sourceCreatedAt'))&&!t.columns.some(c=>c.name==='sourceCreatedAt'),'PARITY_SOURCE_DATE')
    t.columns.push({name:'sourceCreatedAt',type:'string'})
    for(const r of t.rows)r.sourceCreatedAt=r.createdAt
  }
  for(const t of tables){
    need(t.columns?.length&&Array.isArray(t.rows)&&t.rows.every(r=>Number.isSafeInteger(r.id)&&r.id>0)
      &&new Set(t.rows.map(r=>r.id)).size===t.rows.length,'SOURCE_ORDER')
    const cols=t.columns.map(c=>c.name)
    need(new Set(cols).size===cols.length&&cols.every(k=>/^[a-zA-Z][\w]*$/.test(k)&&!['id','createdAt','updatedAt','constructor','prototype'].includes(k)),'INVALID_SCHEMA')
    need(t.columns.every(c=>['string','number','boolean','date'].includes(c.type))
      &&t.rows.every(row=>Object.keys(row).every(k=>cols.includes(k)||['id','createdAt','updatedAt'].includes(k))),'SCHEMA_MISMATCH')
  }
  need(tables.find(t=>t.name===names[0]).rows.length>0,'NO_SOURCE_DEVELOPMENT_LOG')
  need(Array.isArray(privateFlows)&&privateFlows.length===3&&audit?.nodes?.length,'FLOWS_REQUIRED')
  const workflows=[...privateFlows,audit].map(({name,nodes,settings,connections})=>structuredClone({name,nodes,settings,connections}))
  const refs=new Set()
  for(const f of workflows){
    need(f.settings?.timezone==='Asia/Riyadh'&&f.connections&&f.nodes?.length,'WORKFLOW_INVALID')
    for(const n of f.nodes){
      const target=n.parameters?.dataTableId
      if(target){
        if(target.mode==='id' && typeof target.value==='string' && target.value.startsWith('LOCAL_')){
          const mapped=target.value.slice(6)
          need(!target.cachedResultName || target.cachedResultName===mapped,'AMBIGUOUS_TABLE')
          target.cachedResultName=mapped
        }
        need(names.includes(target.cachedResultName),'UNKNOWN_TABLE')
        refs.add(target.cachedResultName)
      }
      for(const [kind,credential] of Object.entries(n.credentials??{})){
        need(kind==='httpHeaderAuth'&&Object.hasOwn(secrets,credential.id),'UNBOUND_CREDENTIAL')
      }
    }
  }
  need(refs.size===names.length,'AUDIT_TABLE_LINKS')
  const hashes=Object.fromEntries(tables.map(t=>[t.name,digest(rows(t))]))
  return {tables,workflows,hashes,sha256:digest([tables,workflows])}
}
const id=v=>{need(typeof v==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(v),'INVALID_ID');return v}
export async function restore(plan,env,transport=fetch){
  const projectId=id(env.HRB_N8N_EMPTY_PROJECT)
  need(env.HRB_N8N_IMPORT_SHA256===plan.sha256 && digest([plan.tables,plan.workflows])===plan.sha256,'SOURCE_HASH_CHANGED')
  need(env.N8N_API_KEY&&Object.values(secrets).every(k=>/^[!-~]{24,512}$/.test(env[k]??''))
    &&new Set(Object.values(secrets).map(k=>env[k])).size===3,'LOCAL_CREDENTIAL_BINDINGS_REQUIRED')
  const api=async(path,payload)=>{
    const response=await transport('http://127.0.0.1:5678/api/v1/'+path,{
      redirect:'error',method:payload?'POST':'GET',signal:AbortSignal.timeout(30000),
      headers:{'X-N8N-API-KEY':env.N8N_API_KEY,'Content-Type':'application/json'},
      body:payload?JSON.stringify(payload):undefined
    })
    need(response.ok,'N8N_LOCAL_HTTP_'+response.status)
    return response.json()
  }
  for(const kind of ['workflows','data-tables']){
    const found=await api(kind+(kind==='workflows'?'?projectId='+projectId:'?filter='+encodeURIComponent(JSON.stringify({projectId}))))
    need(Array.isArray(found.data)&&!found.data.length&&!found.nextCursor,'TARGET_NOT_EMPTY')
  }
  const tables={},credentials={},workflows=[]
  for(const source of plan.tables){
    const {name}=source
    const columns=source.columns.map(({name,type})=>({name,type}))
    const target=await api('data-tables',{name,columns,projectId})
    need(target.name===name&&target.projectId===projectId,'WRONG_TABLE')
    tables[name]=id(target.id)
    const path='data-tables/'+target.id+'/rows'
    const sorted=rows(source)
    for(let i=0;i<sorted.length;i+=100)await api(path,{data:sorted.slice(i,i+100),returnType:'count'})
    const stored=[];let cursor=null
    do{
      const page=await api(path+(cursor?'?cursor='+encodeURIComponent(cursor):''))
      need(Array.isArray(page.data)&&(!page.nextCursor||page.data.length>0),'INVALID_PAGE')
      stored.push(...page.data);cursor=page.nextCursor
      need(stored.length<=sorted.length,'ROW_COUNT')
    }while(cursor)
    need(digest(rows({columns,rows:stored}))===plan.hashes[name],'READBACK_MISMATCH')
  }
  for(const [name,variable] of Object.entries(secrets)){
    const result=await api('credentials',{name,type:'httpHeaderAuth',projectId,data:{name:'Authorization',value:'Bearer '+env[variable]}})
    need(result.name===name&&result.type==='httpHeaderAuth','CREDENTIAL_MISMATCH')
    credentials[name]={name,id:id(result.id)}
  }
  for(const f of structuredClone(plan.workflows)){
    for(const n of f.nodes){
      const ref=n.parameters?.dataTableId
      if(ref){ref.value=tables[ref.cachedResultName];delete ref.cachedResultUrl}
      if(n.credentials?.httpHeaderAuth)n.credentials.httpHeaderAuth=credentials[n.credentials.httpHeaderAuth.id]
    }
    const result=await api('workflows',{...f,projectId})
    need(result.active===false,'ACTIVE_WORKFLOW_UNEXPECTED')
    const saved=await api('workflows/'+id(result.id))
    need(saved.name===f.name&&saved.active===false&&saved.nodes.length===f.nodes.length
      &&f.nodes.every(n=>saved.nodes.some(c=>c.id===n.id&&c.type===n.type&&
        c.parameters?.dataTableId?.value===n.parameters?.dataTableId?.value&&
        c.credentials?.httpHeaderAuth?.id===n.credentials?.httpHeaderAuth?.id)),'WORKFLOW_MISMATCH')
    workflows.push(saved.id)
  }
  return {sha256:plan.sha256,workflows,active:0,tableHash:plan.hashes,credentialsBound:Object.keys(credentials).length}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [mode,tables,audit]=process.argv.slice(2)
  need(['check','restore'].includes(mode)&&tables&&audit,'USAGE_check_or_restore_tablesJSON_auditJSON')
  const load=f=>JSON.parse(readFileSync(f,'utf8'))
  const plan=prepare(load(tables),load(audit),load(new URL('../../integrations/n8n/workflows/hrb-private-agents-and-runtime.json',import.meta.url)))
  console.log(JSON.stringify(mode==='restore'?await restore(plan,process.env):{sha256:plan.sha256,tableHash:plan.hashes,workflows:plan.workflows.length}))
}
