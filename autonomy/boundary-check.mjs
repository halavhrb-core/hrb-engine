import pg from 'pg'
import assert from 'node:assert/strict'
import {build,runner,today} from './run.mjs'
const db=new URL(process.env.DATABASE_URL)
assert.equal(db.hostname,'127.0.0.1')
assert.equal(db.pathname,'/hrb_guard_test')
const admin=new pg.Pool({connectionString:db.href})
db.username='isolated_worker'
const pool=new pg.Pool({connectionString:db.href})
try{
 const worker=runner(pool,'lab-a',{lab:true})
 const q=await worker.run(null,true)
 assert.equal(q.summary.operations,841)
 await pool.query("select set_config('hrb.local_tenant','lab-a',false)")
 for(const sql of ["UPDATE hrb_local.approved SET revoked=false","DELETE FROM hrb_local.requests","UPDATE hrb_local.requests SET payload='{}'"]){
  await assert.rejects(pool.query(sql),e=>e.code==='42501')
 }
 await admin.query("INSERT INTO hrb_local.daily SELECT 'lab-b', day,build,ids FROM hrb_local.daily WHERE tenant='lab-a'")
 await pool.query("select set_config('hrb.local_tenant','lab-b',false)")
 assert.equal((await pool.query('SELECT * FROM hrb_local.daily')).rowCount,0)
 await admin.query("UPDATE hrb_local.approved SET revoked=true WHERE agent='coordinator'")
 await assert.rejects(worker.handle('daily-'+today()+'-coordinator'),/SOURCE_REVOKED/)
 await admin.query("UPDATE hrb_local.approved SET revoked=false")
 await admin.query("UPDATE hrb_local.daily SET day=day-1 WHERE tenant='lab-a'")
 await admin.query("INSERT INTO hrb_local.daily SELECT tenant, day-i, build, ids FROM hrb_local.daily CROSS JOIN generate_series(1,99) i WHERE tenant='lab-a'")
 await assert.rejects(worker.run(null,true),/DAILY_CAP_REACHED/)
 console.log(JSON.stringify({build,scope:'local-restricted-db-role',operations:q.summary.operations,denied_writes:3,foreign_reads:0,revocation:'denied',cycle_101:'denied',failed:0,skipped:0}))
}finally{await pool.end();await admin.end()}
