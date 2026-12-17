// Local PG 16 only. Neither a production repair command nor a dump import endpoint.
import {spawnSync} from 'node:child_process'
import {createHash,randomBytes} from 'node:crypto'
import {readFileSync,writeFileSync,mkdtempSync,rmSync,lstatSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {performance} from 'node:perf_hooks'
import pg from 'pg'

const expected='5509f9ee9bc36662ea6e76b8a26e5f215a91916b78d2683a288857745573be9d'
const sizes={HRB_Development_Log:22,HRB_Dev_Proof:3,HRB_Dev_Docs:13,HRB_Dev_Runs:6,HRB_Release_Parity:4}
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
const hash=x=>digest(JSON.stringify(x))
const requireState=(value,code)=>{if(!value)throw Error(code)}
const id=name=>{requireState(/^[a-zA-Z][a-zA-Z_0-9]*$/.test(name),'SCHEMA_KEY');return '"'+name+'"'}
export function checkedInput(bytes){
 requireState(digest(bytes)===expected,'UNAPPROVED_SOURCE')
 const tables=JSON.parse(bytes)
 requireState(tables.length===5&&tables.every((t,i)=>t.name===Object.keys(sizes)[i]&&t.rows.length===sizes[t.name]),'TABLES')
 return tables.map(({name,columns,rows})=>{
  const fields=['id',...columns.map(c=>c.name),'createdAt','updatedAt']
  const sqlTypes=['integer',...columns.map(c=>c.type==='number'?'integer':'text'),'text','text']
  const original=[...rows].sort((a,b)=>a.id-b.id)
  requireState(rows.every(r=>Object.keys(r).length===fields.length&&fields.every(k=>Object.hasOwn(r,k))),'INVALID_COLUMNS')
  const enc=r=>fields.map(k=>r[k])
  return {name,fields,sqlTypes,original,enc,qualified:'ops.'+id(name),
          rows:rows.length,sha256:hash([name,fields,sqlTypes,original.map(enc)])}
 })
}
export function checkedDump(path,pin){
 requireState(lstatSync(path).isFile()&&digest(readFileSync(path))===pin,'DUMP_HASH_MISMATCH')
}
async function load(client,tables){
 await client.query('BEGIN')
 await client.query('CREATE SCHEMA ops')
 await client.query('GRANT USAGE ON SCHEMA ops TO other_tenant')
 for(const t of tables){
  const cols=t.fields.map((name,i)=>id(name)+' '+t.sqlTypes[i])
  await client.query('CREATE TABLE '+t.qualified+' ('+cols.join(',')+', PRIMARY KEY (id))')
  await client.query('ALTER TABLE '+t.qualified+' ENABLE ROW LEVEL SECURITY')
  await client.query("CREATE POLICY owner_only ON "+t.qualified+" USING (current_user='ops_worker')")
  await client.query('GRANT SELECT ON '+t.qualified+' TO other_tenant')
  const values=t.fields.map((k,i)=>'$'+(i+1)).join(',')
  for(const row of t.original)await client.query('INSERT INTO '+t.qualified+' VALUES ('+values+')',t.enc(row))
 }
 await client.query('COMMIT')
}
async function compare(client,tables){
 const hashes={}
 for(const t of tables){
  const {rows}=await client.query('SELECT * FROM '+t.qualified+' ORDER BY id')
  const actual=hash([t.name,t.fields,t.sqlTypes,rows.map(t.enc)])
  requireState(rows.length===t.rows&&actual===t.sha256,'DATABASE_MISMATCH')
  hashes[t.name]={rows:rows.length,sha256:actual}
 }
 return hashes
}
async function isolated(client,tables){
 let denied=0
 for(const t of tables){
  const rs=await client.query('SELECT id FROM '+t.qualified)
  requireState(rs.rowCount===0,'FOREIGN_LEAK')
  try{await client.query('DELETE FROM '+t.qualified)}
  catch(e){if(e.code!=='42501')throw e;denied++}
 }
 requireState(denied===5,'WRITE_SCOPE')
 return {tables_read:5,foreign_rows:0,denied_writes:denied}
}
export async function rehearse(archive,repository,source){
 requireState(/^[0-9a-f]{40}$/.test(source),'SOURCE_COMMIT_REQUIRED')
 requireState(lstatSync(archive).isFile(),'ARCHIVE_REQUIRED')
 const tables=checkedInput(readFileSync(archive))
 const repo=resolve(repository)
 const agent='platform-maintenance'
 const registry=JSON.parse(readFileSync(join(repo,'config/source-bound-agents.json')))
 const identity=registry.agents.filter(x=>x.id===agent)
 requireState(registry.agents.length===29&&identity.length===1&&identity[0].enabled===true&&identity[0].private_owner_only===true,'IDENTITY')
 const {execute,knowledge}=await import(pathToFileURL(join(repo,'autonomy/sectors/index.mjs')).href)
 requireState(knowledge[agent].operation==='releaseCheck'&&identity[0].domain===knowledge[agent].domain,'OPERATION')
 const manifest={}
 for(const name of ['config/source-bound-agents.json','autonomy/sectors/index.mjs','autonomy/sectors/primitives.mjs','autonomy/sectors/operations.mjs','autonomy/sectors/knowledge.json'])
  manifest[name]=digest(readFileSync(join(repo,name)))
 manifest['autonomy/operations/recovery.mjs']=digest(readFileSync(new URL(import.meta.url)))
 const started=new Date().toISOString(),timings={},checks=[]
 const tmp=mkdtempSync('/tmp/hrb-pgops-'),db=join(tmp,'data'),port=54931,clients=new Set()
 const owner='ops_worker',primary='hrb_operations_test',spare='hrb_recovery_test'
 const host='127.0.0.1'
 const auth=Object.fromEntries(['lab_admin',owner,'other_tenant'].map(name=>[name,randomBytes(32).toString('hex')]))
 const pass=join(tmp,'super.init'),pgpass=join(tmp,'.pgpass')
 writeFileSync(pass,auth.lab_admin+'\n',{mode:0o600,flag:'wx'})
 writeFileSync(pgpass,[primary,spare].map(d=>[host,port,d,owner,auth[owner]].join(':')).join('\n')+'\n',{mode:0o600,flag:'wx'})
 const env={PATH:process.env.PATH,HOME:tmp,PGHOST:host,PGPASSFILE:pgpass,PGPORT:String(port),PGUSER:owner,LC_ALL:'C.UTF-8'}
 function cli(file,args){
  const rs=spawnSync(file,args,{env,timeout:45000,encoding:'utf8',stdio:['ignore','pipe','pipe']})
  requireState(rs.status===0,'UTILITY_FAILED_'+file)
  return rs.stdout.trim()
 }
 async function connect(database,user=owner){
  const c=new pg.Client({host,port,user,database,password:auth[user],ssl:false,connectionTimeoutMillis:5000,statement_timeout:6000})
  await c.connect()
  clients.add(c)
  return c
 }
 const stop=async c=>{await c.end();clients.delete(c)}
 let running=false
 const elapsed=t=>Math.round((performance.now()-t)*100)/100
 try{
  cli('initdb',['-D',db,'-U','lab_admin','--auth-local=reject','--auth-host=scram-sha-256','--pwfile='+pass,'--locale=C.UTF-8','-E','UTF8'])
  cli('pg_ctl',['-D',db,'-l',join(tmp,'postgres.log'),'-o',"-p "+port+" -c listen_addresses=127.0.0.1 -c unix_socket_directories='' -c password_encryption=scram-sha-256",'-w','start'])
  running=true
  const admin=await connect('postgres','lab_admin')
  await admin.query("CREATE ROLE ops_worker LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS PASSWORD '"+auth[owner]+"'")
  await admin.query("CREATE ROLE other_tenant LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS PASSWORD '"+auth.other_tenant+"'")
  for(const name of [primary,spare])await admin.query('CREATE DATABASE '+id(name)+' OWNER ops_worker')
  await stop(admin)
  const writer=await connect(primary)
  const status=(await writer.query("SELECT current_setting('server_version') AS version, inet_server_addr()='127.0.0.1'::inet AND current_setting('listen_addresses')='127.0.0.1' AS loopback_only, NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb) AS restricted FROM pg_roles WHERE rolname=current_user")).rows[0]
  requireState(status.version.startsWith('16.')&&status.loopback_only&&status.restricted,'PG_UNSAFE')
  cli('pg_isready',['-d',primary])
  checks.push('private_loopback_scram_and_role')
  await load(writer,tables)
  const before=await compare(writer,tables)
  const baseline=hash(before)
  checks.push('all_fields_and_original_timestamps')
  const foreign=await connect(primary,'other_tenant')
  const isolation=[await isolated(foreign,tables)]
  await stop(foreign)
  checks.push('source_role_isolation')
  const dump=join(tmp,'snapshot.dump')
  const t0=performance.now()
  cli('pg_dump',['-Fc','--schema=ops','--no-owner','-f',dump,'-d',primary])
  timings.backup_ms=elapsed(t0)
  const raw=readFileSync(dump),pin=digest(raw)
  checkedDump(dump,pin)
  requireState(cli('pg_restore',['--list',dump]).split('\n').filter(r=>r.includes(' TABLE DATA ops ')).length===5,'INCOMPLETE_DUMP')
  checks.push('pg_dump_five_tables')
  function restore(destination,file){
   checkedDump(file,pin)
   cli('pg_restore',['--no-owner','--single-transaction','--exit-on-error','--clean','--if-exists','-d',destination,file])
  }
  const t1=performance.now()
  restore(spare,dump)
  const reader=await connect(spare)
  const restored=hash(await compare(reader,tables))
  requireState(restored===baseline,'RESTORE_DIGEST')
  timings.verify_restore_ms=elapsed(t1)
  checks.push('restore_to_separate_db')
  const outsider=await connect(spare,'other_tenant')
  isolation.push(await isolated(outsider,tables))
  await stop(outsider)
  checks.push('restore_role_isolation')
  const damaged=join(tmp,'damaged.dump')
  raw[Math.floor(raw.length/2)]^=1
  writeFileSync(damaged,raw,{mode:0o600,flag:'wx'})
  let corruptRejected=false
  try{restore(spare,damaged)}catch(e){if(e.message!=='DUMP_HASH_MISMATCH')throw e;corruptRejected=true}
  requireState(corruptRejected&&hash(await compare(reader,tables))===baseline,'DAMAGED_RESTORE')
  checks.push('modified_dump_blocked_before_restore')
  const fault='DELETE FROM '+tables[0].qualified+' WHERE id=(SELECT min(id) FROM '+tables[0].qualified+')'
  await reader.query('BEGIN')
  requireState((await reader.query(fault)).rowCount===1,'FAULT_INJECTION')
  let detected=false
  try{await compare(reader,tables)}catch(e){if(e.message!=='DATABASE_MISMATCH')throw e;detected=true}
  await reader.query('ROLLBACK')
  requireState(detected&&hash(await compare(reader,tables))===baseline,'FAILED_ROLLBACK')
  checks.push('transaction_fault_rollback')
  requireState((await reader.query(fault)).rowCount===1,'COMMITTED_FAULT')
  requireState((await reader.query('SELECT count(*)::int AS n FROM '+tables[0].qualified)).rows[0].n===21,'FAULT_UNCONFIRMED')
  const t2=performance.now()
  restore(spare,dump)
  const recovered=hash(await compare(reader,tables))
  requireState(recovered===baseline&&hash(await compare(writer,tables))===baseline,'RECOVERY_MISMATCH')
  timings.repair_ms=elapsed(t2)
  checks.push('committed_loss_restored','source_unchanged')
  const last=await connect(spare,'other_tenant')
  isolation.push(await isolated(last,tables))
  checks.push('repair_role_isolation')
  const tenantId='private-recovery'
  const repair=hash([pin,baseline,recovered,checks])
  const decision=(good)=>execute(agent,{tenantId,source,build:null,server:null,services:[{id:'HRB705',http:null,healthy:null}],
   backup:{hash:baseline,restoredHash:good?recovered:digest(raw),rehearsed:good},repair:good?repair:null},{tenantId})
  const rejected=decision(false),review=decision(true)
  requireState(rejected.result.action==='HOLD'&&review.result.action==='ROLLBACK_REVIEW'&&!review.result.productionChange&&review.result.repairReceipt===repair,'AGENT_DECISION')
  checks.push('hold_without_verified_restore','agent_local_repair_receipt')
  const summary={scope:'ISOLATED_OWNER_ARCHIVE_ONLY',started,finished:new Date().toISOString(),agent,identity_sha256:hash(identity[0]),source_commit:source,source_archive_sha256:expected,manifest,
   postgres:status,table_checks:before,rows:48,backup_sha256:pin,backup_bytes:raw.length,
   baseline_sha256:baseline,restored_sha256:restored,recovered_sha256:recovered,isolation,timings,checks,
   damaged_dump:'REJECTED',failed_candidate:'ROLLED_BACK',committed_loss_rows:1,recovered_rows:48,
   decision_unverified:rejected.result.action,review,production_verified:false,production_writes:0,permanent_backup:false,off_host_calls:0}
  return {...summary,receipt_sha256:hash(summary)}
 }finally{
  await Promise.allSettled(Array.from(clients,c=>c.end()))
  if(running)cli('pg_ctl',['-D',db,'-m','fast','-w','stop'])
  rmSync(tmp,{recursive:true,force:true})
 }
}
