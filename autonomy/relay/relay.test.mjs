import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import pg from 'pg'
import {localRelay} from './index.mjs'
import {sha} from '../sectors/primitives.mjs'
import {build} from '../run.mjs'
const d=new URL(process.env.DATABASE_URL)
assert.equal(d.href,'postgresql://agent@127.0.0.1:54923/hrb_guard_test')
const from=name=>JSON.parse(readFileSync(join(process.env.HRB_MATRIX,name+'.json')))
const results=from('daily-batch')
const {day,verifiedDailyBuffer:approvedDigest}=from('daily-readback')
const batch={day,results,approvedDigest}
const pool=name=>{const uri=new URL(d);uri.username=name;return new pg.Pool({connectionString:uri.href,max:12})}
const sender=pool('relay_out_a'),receiver=pool('relay_in_a'),b=pool('relay_out_b'),rb=pool('relay_in_b')
const opts={sender,receiver,tenant:'lab-a',lab:true}
const relay=localRelay(opts)
const count=async(db,table)=>Number((await db.query('select count(*) from hrb_relay.'+table)).rows[0].count)
const recovered=[]
let retryElapsed=0
test('persist daily receipt fingerprints under two independent application roles',async t=>{
 try{
  await t.test('synthetic archive rejected outside lab, altered approval rejected before writes',async()=>{
   await assert.rejects(localRelay({...opts,lab:false}).enqueue(batch),/SCOPE/)
   await assert.rejects(relay.enqueue({...batch,approvedDigest:'0'.repeat(64)}),/UNAPPROVED_BUFFER/)
   await assert.rejects(localRelay({...opts,sender:b,receiver:rb,tenant:'lab-b'}).enqueue(batch),/CHILD_BINDING|TENANT_MISMATCH/)
   assert.equal(await count(sender,'events'),0)
  })
  await t.test('29 source records committed once on competing attempts',async()=>{
   const both=await Promise.all([relay.enqueue(batch),relay.enqueue(batch)])
   assert.deepEqual(both.map(x=>x.inserted).sort((a,b)=>a-b),[0,29])
   assert.equal(await count(sender,'events'),29)
  })
  await t.test('untrusted replacement of prior receipt or answer fails',async()=>{
   for(const modify of [r=>r[0].receipt.at='other-time',r=>{const a=JSON.parse(r[0].answer);a[0]={};r[0].answer=JSON.stringify(a)}]){
    const copy=structuredClone(results);modify(copy)
    await assert.rejects(relay.enqueue({day,results:copy,approvedDigest:sha(copy)}),/REPLAY_CONFLICT|CHILD_BINDING/)
   }
  })
  await t.test('denied receiver event access, sender ack insertion, receipt corruption and cross-tenant reads',async()=>{
   await assert.rejects(receiver.query('select * from hrb_relay.events'),e=>e.code==='42501')
   await assert.rejects(sender.query('delete from hrb_relay.acknowledgments'),e=>e.code==='42501')
   const r=results[0].request_id
   const insert='insert into hrb_relay.acknowledgments(tenant,event_id,digest) values($1,$2,$3)'
   const a=['lab-a',r,'0'.repeat(64)]
   await assert.rejects(sender.query(insert,a),e=>e.code==='42501')
   await assert.rejects(receiver.query(insert,a),e=>e.code==='23503')
   await assert.rejects(rb.query(insert,a),e=>e.code==='42501')
   await assert.rejects(sender.query('update hrb_relay.events set delivered_at=now() where event_id=$1',[r]),/ACK_REQUIRED/)
   assert.equal(await count(b,'events'),0)
  })
  await t.test('lost local ACK after commit, retry by different session without second effect',async()=>{
   const broken={query:async(...args)=>{await receiver.query(...args);throw Error('LOST_AFTER_COMMIT')}}
   await assert.rejects(localRelay({...opts,receiver:broken}).sendNext(),/LOST_AFTER_COMMIT/)
   assert.equal(await count(receiver,'acknowledgments'),1)
   const again=pool('relay_out_a')
   try{
    const alt=localRelay({...opts,sender:again})
    recovered.push(await alt.recover(),await alt.recover())
    assert.deepEqual(recovered,[1,0])
   }finally{await again.end()}
  })
  const deliveries=[]
  await t.test('disconnect before commit leaves a durable lease for retry',async()=>{
   const broken={query:async()=>{throw Error('BEFORE_COMMIT')}}
   await assert.rejects(localRelay({...opts,receiver:broken}).sendNext(),/BEFORE_COMMIT/)
   assert.equal(await count(receiver,'acknowledgments'),1)
   assert.equal(await relay.recover(),0)
  })
  await t.test('twelve concurrent readers deliver 27 ready records, skip the pending lease',async()=>{
   await Promise.all(Array.from({length:12},async()=>{while(true){const record=await relay.sendNext();if(!record)break;deliveries.push(record)}}))
   assert.equal(deliveries.length,27)
   assert.equal(new Set(deliveries.map(x=>x.id)).size,27)
   assert(deliveries.every(x=>x.recorded&&x.operation==='syncReceipt'))
   assert.equal(await count(rb,'acknowledgments'),0)
   assert.equal(await count(receiver,'acknowledgments'),28)
   assert.equal(await relay.sendNext(),null)
  })
  await t.test('retry after real lease expiry adds the missing acknowledgment only once',async()=>{
   const [{ms}]=(await sender.query('select ceil(extract(epoch from lease_until-clock_timestamp())*1000)::int ms from hrb_relay.events where delivered_at is null')).rows
   assert(ms>0&&ms<=60000)
   const start=Date.now()
   await new Promise(resolve=>setTimeout(resolve,ms+200))
   retryElapsed=Date.now()-start
   const done=await Promise.all(Array.from({length:12},()=>relay.sendNext()))
   assert.equal(done.filter(v=>v?.recorded).length,1)
   assert.equal(await count(receiver,'acknowledgments'),29)
   assert.deepEqual(await relay.enqueue(batch),{inserted:0,duplicates:29})
   assert.equal(await relay.sendNext(),null)
  })
  const {rows}=await sender.query(`select e.event_id,e.digest,e.attempts,a.received_at,e.delivered_at from hrb_relay.events e join hrb_relay.acknowledgments a using(tenant,event_id,digest) order by e.event_id`)
  assert.equal(rows.length,29)
  assert.equal(rows.filter(r=>r.attempts===1).length,28)
  assert.equal(rows.filter(r=>r.attempts===2).length,1)
  for(const row of rows){
   assert(row.received_at<=row.delivered_at)
   assert.equal(row.digest,sha(results.find(r=>r.request_id===row.event_id).receipt))
  }
  const sources=Object.fromEntries(['index.mjs','install.sql','bind.sql','relay.test.mjs','test-lab.sh'].map(f=>[f,sha(readFileSync(new URL(f,import.meta.url),'utf8'))]))
  const proof={agent:'integrations',build,approvedDigest,at:new Date().toISOString(),sources,scope:'LOCAL_POSTGRESQL_SYNTHETIC',rows,recovered:recovered[0],repeatedRecovery:recovered[1],retryElapsed,leaseSeconds:60,concurrentReaders:12,replayed:29,foreignRows:0,externalDestinations:0,production:false}
  if(process.env.HRB_RELAY_RECEIPT)writeFileSync(process.env.HRB_RELAY_RECEIPT,JSON.stringify({...proof,sha256:sha(proof)},null,2)+'\n',{flag:'wx',mode:0o600})
 }finally{await Promise.all([sender,receiver,b,rb].map(p=>p.end()))}
})
