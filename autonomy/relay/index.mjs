import {build} from '../run.mjs'
import {dailySummary} from '../transport/receipt.mjs'
import {check,sha,scope,day as parseDay} from '../sectors/primitives.mjs'
import {execute,knowledge} from '../sectors/index.mjs'

// Only the host service supplies these pools and the independent readback pin.
// Delivery is limited to a PostgreSQL mailbox, with no callback URL or data export.
const ids=Object.keys(knowledge)
export function localRelay({sender,receiver,tenant,lab=false}){
 check(/^[A-Za-z0-9_.:-]{1,150}$/.test(tenant)&&!['default','1'].includes(tenant),'TENANT')
 check(sender!==receiver&&typeof lab==='boolean','ROLE')
 async function enqueue({results,day,approvedDigest}){
  parseDay(day)
  check(sha(results)===approvedDigest,'UNAPPROVED_BUFFER')
  dailySummary({results,day,build},ids)
  const items=results.map(v=>{
   const r=v.receipt
   check(v.request_id==='daily-'+day+'-'+v.agent_id&&r.agent_id===v.agent_id&&r.build===build
    &&r.synthetic===lab&&r.external_calls===0&&r.scope==='LOCAL_COMPUTATION','SCOPE')
   const values=JSON.parse(v.answer)
   scope(values,tenant)
   check(Array.isArray(values)&&values.length===29,'INCOMPLETE')
   for(const [n,c] of r.children.entries()){
    check(c.operation_id===sha([tenant,v.request_id,v.agent_id,n])&&sha(values[n])===c.output_sha256
     &&c.knowledge_sha256===sha(knowledge[v.agent_id]),'CHILD_BINDING')
   }
   return [tenant,v.request_id,v.agent_id,v.execution_id,build,sha(r)]
  })
  const con=await sender.connect()
  try{
   await con.query('BEGIN')
   let inserted=0
   for(const item of items){
    const result=await con.query('INSERT INTO hrb_relay.events(tenant,event_id,agent,execution_id,build,digest) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(tenant,event_id) DO NOTHING',item)
    if(!result.rowCount){
     const same=await con.query('SELECT 1 FROM hrb_relay.events WHERE tenant=$1 AND event_id=$2 AND agent=$3 AND execution_id=$4 AND build=$5 AND digest=$6',item)
     check(same.rowCount===1,'REPLAY_CONFLICT')
    }
    inserted+=result.rowCount
   }
   await con.query('COMMIT')
   return {inserted,duplicates:items.length-inserted}
  }catch(e){await con.query('ROLLBACK');throw e}finally{con.release()}
 }
 async function sendNext(){
  const {rows:[item]}=await sender.query(`WITH next AS (
   SELECT event_id FROM hrb_relay.events WHERE tenant=$1 AND delivered_at IS NULL
   AND attempts<5 AND (lease_until IS NULL OR lease_until<=now())
   ORDER BY attempts,event_id FOR UPDATE SKIP LOCKED LIMIT 1
  ) UPDATE hrb_relay.events e SET attempts=attempts+1,lease_until=now()+interval '60 seconds'
   FROM next WHERE e.tenant=$1 AND e.event_id=next.event_id
   RETURNING e.event_id,e.digest,e.attempts`,[tenant])
  if(!item)return null
  const args=[tenant,item.event_id,item.digest]
  // Commit receipt on receiver first. A later sender can recover a lost reply.
  await receiver.query('INSERT INTO hrb_relay.acknowledgments(tenant,event_id,digest) VALUES($1,$2,$3) ON CONFLICT (tenant,event_id) DO NOTHING',args)
  return acknowledge(...args)
 }
 async function acknowledge(who,id,digest){
  const {rows:[ack]}=await sender.query(`SELECT event_id id,encode(sha256(convert_to(digest,'UTF8')),'hex') sha256,'RECEIVED' status FROM hrb_relay.acknowledgments
   WHERE tenant=$1 AND event_id=$2 AND digest=$3`,[who,id,digest])
  check(ack,'MISSING_ACK')
  const decision=execute('integrations',{tenantId:who,synthetic:lab,grants:['sync:read','sync:record'],
   events:[{id,payload:digest,ack}]},{tenantId:tenant})
  check(decision.result.accepted.length===1&&decision.result.retry.length===0,'ACK_REJECTED')
  const updated=await sender.query(`UPDATE hrb_relay.events SET delivered_at=now(),lease_until=NULL
   WHERE tenant=$1 AND event_id=$2 AND digest=$3 AND delivered_at IS NULL`,[who,id,digest])
  return {id,recorded:updated.rowCount===1,operation:decision.operation,decision:decision.output_sha256}
 }
 async function recover(){
  const {rows}=await sender.query(`SELECT e.event_id,e.digest FROM hrb_relay.events e
   JOIN hrb_relay.acknowledgments a USING(tenant,event_id,digest)
   WHERE e.tenant=$1 AND e.delivered_at IS NULL ORDER BY e.event_id`,[tenant])
  let count=0
  for(const row of rows)count+=Number((await acknowledge(tenant,row.event_id,row.digest)).recorded)
  return count
 }
 return {enqueue,sendNext,recover}
}
