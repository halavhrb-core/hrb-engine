import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {createHash} from 'node:crypto'
import {audit} from './audit.mjs'

const dir=resolve(process.env.HRB_AUDIT_MATRIX),repo=resolve(process.env.HRB_AUDIT_REPO)
const files=['n8n-batch','n8n-executor','coordinator','first','repeat','daily-batch','daily-readback']
const bytes=files.map(name=>readFileSync(join(dir,name+'.json')))
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
const corrupt=(name,code,mutate)=>test(name,async t=>{
 const temp=mkdtempSync(join(process.env.HRB_AUDIT_TMP,'.audit-test-'))
 t.after(()=>rmSync(temp,{recursive:true,force:true}))
 const data=bytes.map(b=>JSON.parse(b))
 const [rows,exec,c,first,repeat,day,proof]=data
 mutate({rows,exec,c,first,repeat,day,proof})
 // Refresh all publicly recomputable outer hashes so these cannot mask inner failures.
 proof.verifiedDailyBuffer=sha(day)
 const {record_sha256,...core}=c
 c.record_sha256=first.record_sha256=repeat.record_sha256=sha(core)
 for(const [i,name] of files.entries())writeFileSync(join(temp,name+'.json'),JSON.stringify(data[i]),{mode:0o600})
 await assert.rejects(audit(temp,repo,true),{message:code})
})
test('full daily and owner execution are verified separately and stay in lab scope',async()=>{
 const result=await audit(dir,repo,true)
 assert.equal(result.explicit_batch.business_invariants,841)
 assert.equal(result.explicit_batch.foreign_tenant_rejections,841)
 assert.equal(result.daily_summary.verified_daily_outputs,841)
 assert.equal(result.daily_summary.coordinator_report_digest_matched,true)
 assert.equal(result.production_decision,'REJECT')
 assert.equal(result.deployment_approved,false)
})
corrupt('missing explicit row','ROW_COUNT',({rows})=>rows.pop())
corrupt('missing daily row','DAILY_ROW_COUNT',({day})=>day.pop())
corrupt('daily build replaced','DAILY_SCOPE',({day})=>day[0].receipt.build='f'.repeat(64))
corrupt('daily synthetic marker cleared','DAILY_SCOPE',({day})=>day[0].receipt.synthetic=false)
corrupt('daily publication claimed','DAILY_READBACK',({proof})=>proof.productionRelease=true)
corrupt('daily execution detached','DAILY_IDENTITY',({day})=>day[1].execution_id=day[0].execution_id)
corrupt('daily fee marker','EXTERNAL_USAGE',({day})=>day[0].receipt.external_calls=1)
corrupt('duplicate owner execution','DUPLICATE',({rows})=>rows[1].receipt.execution_id=rows[1].execution_id=rows[0].execution_id)
corrupt('repeated operation id','CHILD_BINDING',({rows})=>rows[0].receipt.children[1].operation_id=rows[0].receipt.children[0].operation_id)
corrupt('all source hashes replaced','CHILD_BINDING',({rows})=>rows[0].receipt.children.forEach(x=>x.source_sha256='a'.repeat(64)))
corrupt('wrong knowledge digest','CHILD_BINDING',({rows})=>rows[0].receipt.children[3].knowledge_sha256='8'.repeat(64))
corrupt('changed daily input','DAILY_CHILD_BINDING',({day})=>day[0].receipt.children[0].input_sha256='5'.repeat(64))
corrupt('daily and explicit answer forged with matching output hashes','OUTPUT_REPLAY',({day,rows})=>{
 for(const r of [rows[1],day[1]]){
  const a=JSON.parse(r.answer);a[0].cash+=1000;r.answer=JSON.stringify(a);r.receipt.children[0].output_sha256=sha(a[0])
 }
})
corrupt('foreign tenant injected into daily answer','FOREIGN_SCOPE',({day})=>{
 const r=day[0],a=JSON.parse(r.answer);a[1].nested={tenant_id:'lab-b'};r.answer=JSON.stringify(a);r.receipt.children[1].output_sha256=sha(a[1])
})
corrupt('replay dispatched again','DAY_REPEAT',({repeat})=>repeat.dispatched_this_run=29)
corrupt('wrong operation set despite valid coordinator record digest','DAY_OPERATION_KEYS',({c,first,repeat})=>{
 for(const report of [c,first,repeat])report.operations_sha256='f'.repeat(64)
})
corrupt('wrong coordinator payload despite recomputed state digest','DAILY_REPORT_DIGEST',({c,first,repeat})=>{
 for(const report of [c,first,repeat])report.evidence_sha256='a'.repeat(64)
})
corrupt('rewritten envelope despite matching fields','ARCHIVE_DRIFT',({proof})=>proof.at='2026-12-17T00:00:00.000Z')
