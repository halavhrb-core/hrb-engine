import {randomUUID,createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
export const install=pool=>pool.query(readFileSync(new URL('install.sql',import.meta.url),'utf8'))
const check=(condition,reason)=>{if(!condition)throw Error(reason)}
const slug=v=>typeof v==='string' && /^[a-zA-Z0-9_-]{1,96}$/.test(v)
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex')
const content=j=>j.channel!=='site'?j.body:'<!doctype html><meta charset="utf-8"><main dir="auto">'+j.body.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')+'</main>'
const url=j=>'/internal/'+j.tenant+'/'+j.channel+'/'+j.destination
// Only authenticated host code may construct this context. No public route or outbound adapter.
export function publisher(pool,{tenant,actor,role}){
 check(slug(tenant)&&slug(actor)&&!['default','1'].includes(tenant),'INVALID_SCOPE')
 async function tx(allowed,fn){
  check(allowed.includes(role),'FORBIDDEN')
  const c=await pool.connect()
  try{
   await c.query('BEGIN')
   await c.query("SELECT set_config('hrb.local_tenant',$1,true)",[tenant])
   await c.query('SET LOCAL search_path=pg_catalog,hrb_publish')
   const q=async(sql,...args)=>(await c.query(sql,[tenant,...args])).rows
   const event=(id,name,detail=null)=>q('INSERT INTO history(tenant,id,actor,event,detail) VALUES($1,$2,$3,$4,$5)',id,actor,name,detail)
   const job=async id=>{
    const [j]=await q('SELECT * FROM jobs WHERE tenant=$1 AND id=$2 FOR UPDATE',id)
    check(j,'MISSING')
    return j
   }
   const result=await fn(q,job,event)
   await c.query('COMMIT')
   return result
  }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
 }
 return {
  draft({id,channel,destination,body}){
   return tx(['author'],async(q,job,event)=>{
    check(slug(id)&&slug(destination)&&['email','work','site','post'].includes(channel)&&typeof body==='string'&&body.trim()&&body.length<=65536,'INVALID_DRAFT')
    const digest=hash([tenant,id,actor,channel,destination,body])
    const made=await q('INSERT INTO jobs(tenant,id,author,channel,destination,body,digest) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING id',id,actor,channel,destination,body,digest)
    const j=await job(id)
    check(j.digest===digest,'ID_CONFLICT')
    if(made.length)await event(id,'draft',digest)
    return {id,digest,state:j.state}
   })
  },
  preview(id){
   return tx(['author','reviewer'],async(q,job,event)=>{
    const j=await job(id)
    check(role==='reviewer'||j.author===actor,'FORBIDDEN')
    await event(id,'preview',j.digest)
    return {url:url(j)+'/preview/'+id,content:content(j),digest:j.digest,state:j.state}
   })
  },
  approve(id,digest){
   return tx(['reviewer'],async(q,job,event)=>{
    const j=await job(id)
    check(j.author!==actor && j.state==='draft' && j.digest===digest,'REVIEW_REQUIRED')
    check((await q("SELECT 1 FROM history WHERE tenant=$1 AND id=$2 AND actor=$3 AND event='preview' AND detail=$4",id,actor,digest)).length,'PREVIEW_REQUIRED')
    await q("UPDATE jobs SET state='queued',reviewer=$3,approved=now() WHERE tenant=$1 AND id=$2",id,actor)
    await event(id,'approved',digest)
    return 'queued'
   })
  },
  subscribe(channel,enabled){
   return tx(['recipient'],async q=>{
    check(['email','post','work'].includes(channel)&&typeof enabled==='boolean','BAD_CHANNEL')
    await q('INSERT INTO contacts(tenant,recipient,channel,enabled) VALUES ($1,$2,$3,$4) ON CONFLICT(tenant,recipient,channel) DO UPDATE SET enabled=$4,modified=clock_timestamp()',actor,channel,enabled)
   })
  },
  cancel(id){return tx(['author'],async(q,job,event)=>{
   const j=await job(id)
   check(j.author===actor && ['draft','queued','failed'].includes(j.state),'CANNOT_CANCEL')
   await q("UPDATE jobs SET state='cancelled' WHERE tenant=$1 AND id=$2",id)
   await event(id,'cancelled')
  })},
  retry(id){return tx(['reviewer'],async(q,job,event)=>{
   const j=await job(id)
   check(j.reviewer===actor&&j.state==='failed'&&j.attempts<3,'CANNOT_RETRY')
   await q("UPDATE jobs SET state='queued',error=null WHERE tenant=$1 AND id=$2",id)
   await event(id,'retry')
  })},
  work(){return tx(['worker'],async(q,job,event)=>{
   const [j]=await q("SELECT * FROM jobs WHERE tenant=$1 AND state='queued' ORDER BY approved,id LIMIT 1 FOR UPDATE SKIP LOCKED")
   if(!j)return null
   const {id,channel,destination}=j
   check(j.reviewer&&j.approved&&j.reviewer!==j.author&&hash([tenant,id,j.author,channel,destination,j.body])===j.digest,'BAD_APPROVAL')
   if(channel!=='site'&&!(await q('SELECT enabled FROM contacts WHERE tenant=$1 AND recipient=$2 AND channel=$3 FOR SHARE',destination,channel))[0]?.enabled){
    await q("UPDATE jobs SET state='failed',attempts=attempts+1,error='DESTINATION_DISABLED' WHERE tenant=$1 AND id=$2",id)
    await event(id,'failed','DESTINATION_DISABLED')
    return {id,status:'failed',reason:'DESTINATION_DISABLED'}
   }
   const [delivery]=await q('INSERT INTO deliveries(tenant,id,delivery_id,content) VALUES($1,$2,$3,$4) RETURNING delivery_id,version,issued',id,randomUUID(),content(j))
   if(channel==='site')await q('INSERT INTO sites(tenant,slug,id) VALUES($1,$2,$3) ON CONFLICT(tenant,slug) DO UPDATE SET id=$3',destination,id)
   await q("UPDATE jobs SET state='sent',attempts=attempts+1 WHERE tenant=$1 AND id=$2",id)
   await event(id,'sent',delivery.delivery_id)
   return {id,status:'sent',channel,destination:url(j),...delivery,digest:j.digest,attempt:j.attempts+1}
  })},
  rollback(slug,from,to){return tx(['reviewer'],async(q,job,event)=>{
   const target=await job(to)
   check(target.channel==='site'&&target.destination===slug&&target.author!==actor,'BAD_ROLLBACK')
   const changed=await q('UPDATE sites s SET id=$4 FROM deliveries old,deliveries live WHERE s.tenant=$1 AND s.slug=$2 AND s.id=$3 AND old.tenant=s.tenant AND old.id=$4 AND live.tenant=s.tenant AND live.id=s.id AND old.version<live.version RETURNING s.id',slug,from,to)
   check(changed.length===1,'STALE_VERSION')
   await event(to,'rollback',from)
   return to
  })},
  read(slug){return tx(['recipient','reviewer'],async q=>(await q('SELECT d.id,d.version,d.content FROM sites s JOIN deliveries d USING(tenant,id) WHERE s.tenant=$1 AND s.slug=$2',slug))[0]??null)},
  list(channel){return tx(['recipient'],q=>q("SELECT d.id,d.delivery_id,d.issued,d.content FROM deliveries d JOIN jobs j USING(tenant,id) WHERE d.tenant=$1 AND j.destination=$2 AND j.channel=$3 AND j.channel<>'site' ORDER BY d.version",actor,channel))}
 }
}
