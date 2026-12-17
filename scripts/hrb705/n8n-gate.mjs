// Validate immediate deployment and the next 09:00 slot without enqueueing, admitting or writing a job.
import pg from 'pg'
import {pathToFileURL} from 'node:url'
import {execute,knowledge} from '../../autonomy/sectors/index.mjs'
import {sha,check} from '../../autonomy/sectors/primitives.mjs'
import {build} from '../../autonomy/run.mjs'

export function validate(rows,tenant) {
  const agents = new Set(Object.keys(knowledge))
  check(rows.length===29 && agents.size===29,'MISSING_APPROVED_INPUT')
  for (const row of rows) {
    check(agents.delete(row.agent) && sha(row.payload)===row.digest &&
      row.reviewer?.trim() && row.synthetic===false && row.revoked===false,'UNVERIFIED_SOURCE')
    const operations=JSON.parse(row.payload)
    check(Array.isArray(operations) && operations.length===29 && new Set(operations.map(sha)).size===29,'SLOTS')
    for (const op of operations) {
      check(op.tenantId===tenant && op.synthetic===false,'SOURCE_MISMATCH')
      const result=execute(row.agent,op,{tenantId:tenant})
      check(!result.synthetic && result.external_calls===0,'PROVIDER_FORBIDDEN')
    }
  }
  return {agents:29,operations:841,build}
}

export function requiredDays(slot,count) {
  check(!count.future && (count.current_build===null || count.current_build===build),'DAILY_BUILD_CHANGED')
  const projected=count.used+(count.current_build===null ? 1 : 0)
  check(projected<=100,'DAILY_CAP_REACHED')
  // The 100th slot is terminal. No additional approvals are needed after it.
  return projected===100 ? [slot.current_day] : [...new Set([slot.current_day,slot.day])]
}

async function preflight() {
  const tenant=process.env.HRB_LOCAL_TENANT
  const db=new pg.Client({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:5000})
  await db.connect()
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
    const {rows:[slot]}=await db.query(`select set_config('hrb.local_tenant',$1,true),
      (now() at time zone 'Asia/Riyadh')::date::text as current_day,
      ((now() at time zone 'Asia/Riyadh' - interval '9 hours')::date + 1)::text as day,
      current_user as login,current_database() as db`,[tenant])
    check(slot.login==='hrb_autonomy' && slot.db==='hrb_autonomy','DATABASE_IDENTITY')
    const {rows:[count]}=await db.query(`select count(*)::int as used,
      max(build) filter (where day=$2) as current_build, bool_or(day>$2) as future
      from hrb_local.daily where tenant=$1`,[tenant,slot.current_day])
    const days=requiredDays(slot,count)
    let summary
    for (const day of days) {
      const {rows}=await db.query(`select agent,payload,digest,reviewer,synthetic,revoked
        from hrb_local.approved where tenant=$1 and day=$2 and not synthetic and not revoked
        and expires > greatest(now()+interval '4 minutes',(($2::date + time '09:02') at time zone 'Asia/Riyadh'))`, [tenant, day])
      summary=validate(rows,tenant)
    }
    console.log(JSON.stringify({day:days.at(-1),verified_days:days,...summary}))
  } finally {
    await db.end()
  }
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  preflight().catch(e=>{
    console.error(/^[A-Z_]+$/.test(e.message)?e.message:'LIVE_SOURCE_GATE')
    process.exitCode=65
  })
}
