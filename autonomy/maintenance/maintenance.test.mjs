import {test,after,before} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import pg from 'pg'
import {forecast,applyEvent} from './index.mjs'
assert.equal(process.env.PGDATABASE,'hrb_maintenance_test')
assert.equal(process.env.PGHOST,'127.0.0.1')
assert.equal(process.env.PGPORT,'55232')
const admin=new pg.Pool(), worker=new pg.Pool({user:'worker',password:process.env.HRB_TEST_WORKER_KEY,max:12})
const a={tenantId:'lab-a',actorId:1,manager:true}, b={...a,tenantId:'lab-b'}
const assetId=randomUUID(),planId=randomUUID(),later=randomUUID(),policy={tenantId:a.tenantId,assetId,intervalDays:30,limit:70}
let rows
before(async()=>{
 const {rows:[{today}]}=await admin.query("SELECT to_char(current_date,'YYYY-MM-DD') today")
 const sensors=[20,80,12,10,86,16,74,20,32,90,36,75,40,13,84]
 rows=sensors.map((sensor,i)=>({tenantId:a.tenantId,assetId,sensor,day:new Date(Date.parse(today)-(14-i)*86400000).toISOString().slice(0,10),
  failed:[2,5,7,8,10,12].includes(i),serviced:[0,2,5,7,10,12].includes(i)}))
 await admin.query("INSERT INTO tenants VALUES('lab-a'),('lab-b');INSERT INTO branches VALUES('lab-a',1),('lab-b',1)")
 await admin.query("INSERT INTO factory_maintenance_assets(id,tenant_id,branch_id,asset_code,name,created_by) VALUES ($1,'lab-a',1,'C1','pump',1)",[assetId])
 await admin.query(`INSERT INTO factory_maintenance_plans(id,tenant_id,asset_id,name,frequency_days,next_due_date,created_by)
  VALUES($1,'lab-a',$2,'A',30,current_date-1,1),($3,'lab-a',$2,'B',30,current_date+10,1)`,[planId,assetId,later])
})
after(async()=>{await Promise.all([admin.end(),worker.end()])})
test('rolling fault prediction and later observations',()=>{
 const out=forecast(rows,policy)
 assert.equal(out.metrics.samples,10)
 assert.equal(out.next.predictedFailure,true)
 assert.ok(out.metrics.mae>0 && out.metrics.brier>0 && out.metrics.accuracy<1 && out.metrics.accuracy>0)
 const alt=structuredClone(rows)
 alt[10].failed=false;alt[10].sensor=200
 const changed=forecast(alt,policy)
 for(const key of ['risk','sensor','predictedFailure']) assert.equal(changed.validation[5][key],out.validation[5][key])
 assert.notEqual(changed.validation[5].error,out.validation[5].error)
 assert.notEqual(changed.metrics.mae,out.metrics.mae)
 console.log(JSON.stringify({metrics:out.metrics,next:out.next}))
})
test('no mixed tenant, sensor gaps or future labels',()=>{
 assert.throws(()=>forecast(rows,{...policy,tenantId:b.tenantId}),/FOREIGN_HISTORY/)
 assert.throws(()=>forecast(rows.slice().reverse(),policy),/DAILY_SEQUENCE|INVALID_READING/)
 assert.throws(()=>forecast(rows.slice(0,5),policy),/HISTORY_REQUIRED/)
 assert.throws(()=>forecast(rows.map((r,i)=>i===2?{...r,sensor:NaN}:r),policy),/INVALID_READING/)
})
const submit=(e,owner=a)=>applyEvent(worker,owner,e)
test('12 concurrent requests, one opening, strict transition, completion and one later due date',async()=>{
 const event={requestId:'create',status:'OPEN',planId}
 const results=await Promise.all(Array.from({length:12},()=>submit(event)))
 assert.equal(results.filter(r=>!r.replay).length,1)
 assert.equal(new Set(results.map(r=>r.orderId)).size,1)
 const orderId=results[0].orderId
 await assert.rejects(submit({...event,requestId:'again'}),/ALREADY_OPEN/)
 await assert.rejects(submit({...event,planId:later}),/REPLAY_CONFLICT/)
 const start={requestId:'start',status:'IN_PROGRESS',orderId}
 const done={requestId:'finish',status:'COMPLETED',orderId,note:'verified'}
 await assert.rejects(submit(done),/INVALID_TRANSITION/)
 await assert.rejects(submit(start,b),/INVALID_TRANSITION/)
 await assert.rejects(submit(start,{...a,manager:false}),/FORBIDDEN/)
 await submit(start)
 await assert.rejects(submit({...done,note:''}),/EVIDENCE_REQUIRED/)
 await submit(done)
 assert.equal((await submit(done)).replay,true)
 const {rows:[data]}=await admin.query('SELECT next_due_date-current_date AS days FROM factory_maintenance_plans WHERE id=$1',[planId])
 assert.equal(data.days,30)
 const {rows:events}=await admin.query('SELECT status FROM hrb_maintenance_events WHERE order_id=$1 ORDER BY recorded_at',[orderId])
 assert.deepEqual(events.map(r=>r.status),['OPEN','IN_PROGRESS','COMPLETED'])
})
test('early fault opens work order and stores readings, cancellation is terminal',async()=>{
 const event={requestId:'forecast',planId:later,status:'OPEN'}
 await assert.rejects(submit(event),/NOT_DUE/)
 await assert.rejects(submit({...event,history:rows.slice(0,-1),limit:70}),/STALE_FORECAST/)
 const {orderId}=await submit({...event,history:rows,limit:70})
 const {rows:[row]}=await admin.query('SELECT details FROM hrb_maintenance_events WHERE order_id=$1',[orderId])
 assert.deepEqual(row.details.event.history,rows)
 assert.equal(row.details.prediction.next.predictedFailure,true)
 await submit({requestId:'cancel',orderId,status:'CANCELLED',note:'verified'})
 await assert.rejects(submit({requestId:'restart',orderId,status:'IN_PROGRESS'}),/INVALID_TRANSITION/)
})
test('independent database session enforces event RLS and append-only permissions',async()=>{
 const c=await worker.connect()
 try {
  await c.query("SELECT set_config('hrb.maintenance_tenant','lab-b',false)")
  assert.equal((await c.query('SELECT * FROM hrb_maintenance_events')).rowCount,0)
  await c.query("SELECT set_config('hrb.maintenance_tenant','lab-a',false)")
  assert.equal((await c.query('SELECT * FROM hrb_maintenance_events')).rowCount,5)
  await assert.rejects(c.query('DELETE FROM hrb_maintenance_events'),{code:'42501'})
 } finally {c.release(true)}
})
