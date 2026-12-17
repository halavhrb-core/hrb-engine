import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import {rehearse,checkedInput} from './recovery.mjs'

const {HRB_OPS_ARCHIVE:input,HRB_OPS_RECEIPT:output,HRB_OPS_SOURCE_COMMIT:commit}=process.env
const root=process.env.HRB_OPS_REPOSITORY||fileURLToPath(new URL('../../',import.meta.url))
const hash=a=>createHash('sha256').update(JSON.stringify(a)).digest('hex')
test('archive allowlist and 48 original records',()=>{
 const data=checkedInput(readFileSync(input))
 assert.deepEqual(data.map(t=>t.rows),[22,3,13,6,4])
})
test('reject changed source before database creation',()=>{
 const copy=readFileSync(input)
 copy[1]^=1
 assert.throws(()=>checkedInput(copy),/UNAPPROVED_SOURCE/)
})
test('reject an abbreviated release identity',async()=>{
 await assert.rejects(rehearse(input,root,'8a36af89'),/SOURCE_COMMIT_REQUIRED/)
})
test('run the registered maintenance agent with a fresh PostgreSQL backup, fault and recovery',async()=>{
 let receipt
 try{receipt=await rehearse(input,root,commit)}
 catch(e){throw Error(/^[A-Z_]+(?:pg_\w+|initdb)?$/.test(e.message)?e.message:'RECOVERY_FAILED_'+(e.code??'UNSPECIFIED'))}
 const {receipt_sha256,...r}=receipt
 assert.equal(receipt_sha256,hash(r))
 assert.equal(r.restored_sha256,r.baseline_sha256)
 assert.equal(r.recovered_sha256,r.baseline_sha256)
 assert.equal(r.recovered_rows,48)
 assert.equal(r.checks.length,13)
 assert.equal(new Set(r.checks).size,13)
 assert.equal(r.isolation.length,3)
 for(const i of r.isolation)assert.deepEqual(i,{tables_read:5,foreign_rows:0,denied_writes:5})
 assert.equal(r.review.agent_id,'platform-maintenance')
 assert.equal(r.review.result.restored,true)
 assert.equal(r.review.result.aligned,false)
 assert.equal(r.review.output_sha256,hash(r.review.result))
 assert.equal(r.production_verified,false)
 assert.equal(r.off_host_calls,0)
 assert.equal(r.postgres.loopback_only,true)
 assert.equal(r.postgres.restricted,true)
 assert.equal(r.permanent_backup,false)
 assert.equal(r.production_writes,0)
 if(output)writeFileSync(resolve(output),JSON.stringify(receipt,null,2)+'\n',{flag:'wx',mode:0o600})
})
