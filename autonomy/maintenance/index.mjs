import {createHash, randomUUID} from 'node:crypto'

function check(ok, reason) { if (!ok) throw Error(reason) }
const token = s => typeof s==='string' && /^[A-Za-z0-9_.:-]{1,64}$/.test(s)
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const isDay = s => typeof s==='string' && /^\d{4}-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s

// One daily series per tenant/asset. The fault recorded on day t+1 is a
// label, never a feature for the prediction made at the end of day t.
export function forecast(history, policy) {
  const {tenantId,assetId,limit,intervalDays,window=30}=policy
  check(token(tenantId) && token(assetId) && Number.isFinite(limit) &&
    Number.isSafeInteger(intervalDays) && intervalDays>0 && intervalDays<=3650 &&
    Number.isInteger(window) && window>=4 && window<=365, 'BAD_POLICY')
  check(Array.isArray(history) && history.length>=7 && history.length<=3660, 'HISTORY_REQUIRED')
  let age=0
  const rows=history.map((row,i)=>{
    check(row.tenantId===tenantId && row.assetId===assetId,'FOREIGN_HISTORY')
    check(isDay(row.day) && (!i || Date.parse(row.day)-Date.parse(history[i-1].day)===86400000),'DAILY_SEQUENCE_REQUIRED')
    check(Number.isFinite(row.sensor) && Math.abs(row.sensor)<1e10 && typeof row.failed==='boolean' &&
      typeof row.serviced==='boolean' && (i>0 || row.serviced),'INVALID_READING')
    age=row.serviced?0:age+1
    return {...row,age,stress:!row.serviced && (row.sensor>=limit || age>=intervalDays)}
  })
  function predict(i){
    const first=Math.max(0,i-window)
    const similar=[]
    for(let t=first;t<i;t++) if(rows[t].stress===rows[i].stress) similar.push(rows[t+1].failed)
    // Laplace smoothing. If this operating regime has no previous outcomes,
    // abstain from an automatic fault alert until two outcomes are observed.
    const risk=(similar.filter(Boolean).length+1)/(similar.length+2)
    const predictedFailure=similar.length>=2 && risk>=0.5
    const sensor=rows[i].sensor+(rows[i].sensor-rows[first].sensor)/(i-first)
    return {asOf:rows[i].day,trainingPairs:similar.length,risk,predictedFailure,sensor}
  }
  const validation=[]
  let hits=0, errors=0, brier=0, tp=0,fp=0,fn=0
  for(let i=4;i<rows.length-1;i++){
    const prediction=predict(i), actual=rows[i+1]
    const error=Math.abs(actual.sensor-prediction.sensor)
    errors+=error
    brier+=(prediction.risk-Number(actual.failed))**2
    if(prediction.predictedFailure===actual.failed) hits++
    if(prediction.predictedFailure && actual.failed) tp++
    if(prediction.predictedFailure && !actual.failed) fp++
    if(!prediction.predictedFailure && actual.failed) fn++
    validation.push({...prediction,actualDay:actual.day,actualFailure:actual.failed,actualSensor:actual.sensor,error})
  }
  const n=validation.length
  return {assetId,tenantId,historySha256:hash(history),next:predict(rows.length-1),
    metrics:{samples:n,hits,accuracy:hits/n,mae:errors/n,brier:brier/n,tp,fp,fn},validation}
}

// The authenticated server supplies context; it is not part of the event body.
// This uses the existing ownerMaintenance OPEN -> IN_PROGRESS -> COMPLETED state machine.
export async function applyEvent(pool, context, event){
  const {tenantId,actorId,manager}=context
  check(manager===true && token(tenantId) && !['1','default'].includes(tenantId) &&
    Number.isSafeInteger(actorId) && actorId>0,'FORBIDDEN')
  const {requestId,status}=event
  check(token(requestId) && !Object.hasOwn(event,'tenantId') &&
    ['OPEN','IN_PROGRESS','COMPLETED','CANCELLED'].includes(status),'INVALID_EVENT')
  const snapshot=structuredClone(event)
  const digest=hash([tenantId,actorId,snapshot])
  const c=await pool.connect()
  try {
    await c.query('BEGIN')
    await c.query("SELECT set_config('hrb.maintenance_tenant',$1,true)",[tenantId])
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[JSON.stringify([tenantId,requestId])])
    const previous=await c.query('SELECT digest,order_id,status FROM public.hrb_maintenance_events WHERE tenant_id=$1 AND request_id=$2',[tenantId,requestId])
    if(previous.rowCount){
      const row=previous.rows[0]
      check(row.digest===digest,'REPLAY_CONFLICT')
      await c.query('COMMIT')
      return {orderId:row.order_id,status:row.status,digest,replay:true}
    }
    let orderId=snapshot.orderId, prediction=null
    if(status==='OPEN'){
      const plan=await c.query(`SELECT p.asset_id,p.frequency_days,p.name,p.next_due_date<=CURRENT_DATE due,
          to_char(CURRENT_DATE,'YYYY-MM-DD') today,a.criticality
        FROM public.factory_maintenance_plans p JOIN public.factory_maintenance_assets a
        ON a.tenant_id=p.tenant_id AND a.id=p.asset_id
        WHERE p.tenant_id=$1 AND p.id=$2 AND p.is_active AND a.status='ACTIVE' AND a.archived_at IS NULL
        FOR UPDATE OF p`,[tenantId,snapshot.planId])
      check(plan.rowCount===1,'PLAN_UNAVAILABLE')
      const p=plan.rows[0]
      if(snapshot.history!==undefined){
        prediction=forecast(snapshot.history,{tenantId,assetId:p.asset_id,intervalDays:p.frequency_days,limit:snapshot.limit})
        check(prediction.next.asOf===p.today,'STALE_FORECAST')
      }
      check(p.due || prediction?.next.predictedFailure,'NOT_DUE')
      orderId=randomUUID()
      const created=await c.query(`INSERT INTO public.factory_maintenance_work_orders
        (id,tenant_id,asset_id,plan_id,title,priority,status,due_date,created_by)
        VALUES($1,$2,$3,$4,$5,$6,'OPEN',CURRENT_DATE,$7) ON CONFLICT DO NOTHING`,
        [orderId,tenantId,p.asset_id,snapshot.planId,(p.due?'صيانة وقائية ':'إنذار تنبؤي ')+p.name,p.criticality,actorId])
      check(created.rowCount===1,'ALREADY_OPEN')
    } else {
      const note=snapshot.note??null
      check((status==='IN_PROGRESS' && note===null) ||
        (typeof note==='string' && note.trim().length>0 && note.length<=4000),'EVIDENCE_REQUIRED')
      const acceptable=status==='COMPLETED'?['IN_PROGRESS']:status==='CANCELLED'?['OPEN','IN_PROGRESS']:['OPEN']
      const updated=await c.query(`UPDATE public.factory_maintenance_work_orders SET
        status=$3::varchar,updated_at=now(),notes=coalesce($4,notes),
        started_at=CASE WHEN $3::varchar='IN_PROGRESS' THEN now() ELSE started_at END,
        completed_at=CASE WHEN $3::varchar='COMPLETED' THEN now() ELSE completed_at END
        WHERE tenant_id=$1 AND id=$2 AND status=ANY($5::text[]) RETURNING plan_id`,
        [tenantId,orderId,status,note,acceptable])
      check(updated.rowCount===1,'INVALID_TRANSITION')
      if(status==='COMPLETED' && updated.rows[0].plan_id) await c.query(`UPDATE public.factory_maintenance_plans
        SET next_due_date=greatest(next_due_date,CURRENT_DATE)+frequency_days,updated_at=now()
        WHERE tenant_id=$1 AND id=$2`,[tenantId,updated.rows[0].plan_id])
    }
    await c.query(`INSERT INTO public.hrb_maintenance_events
      (tenant_id,request_id,order_id,actor_id,status,digest,details) VALUES($1,$2,$3,$4,$5,$6,$7)`,
      [tenantId,requestId,orderId,actorId,status,digest,JSON.stringify({event:snapshot,prediction})])
    await c.query('COMMIT')
    return {orderId,status,digest,replay:false}
  } catch(e) {
    await c.query('ROLLBACK')
    throw e
  } finally { c.release() }
}
