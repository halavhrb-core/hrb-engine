// Local receipts only. The caller cannot substitute a manifest, reviewer or test result.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { strict as assert } from 'node:assert'
import { pathToFileURL } from 'node:url'

const pin='ab0ea7a1a4823c9620aefcce90580d2ec621acf937d1b4982ce92007c3cfe749'
const root=new URL('../../',import.meta.url)
const stored=new URL('docs/operations/evidence/autonomy/local-acceptance.json',root)
const input=new URL('./suite.json',import.meta.url)
const rawHash=value=>createHash('sha256').update(value).digest('hex')
const hash=value=>rawHash(JSON.stringify(value))
const isHash=value=>assert.match(value,/^[a-f0-9]{64}$/)
const time=stamp=>{const ms=Date.parse(stamp);assert.ok(Number.isFinite(ms));return ms}
const ensure=(yes,why)=>assert.ok(yes,why)
const expected={
 'OFFICE-01':'office','FARMS-01':'farms','QA-01':'registry','LEDGER-01':'ledger',
 'HUB-01':'hub','HOME-01':'home','FIN-01':'finance','FIELD-01':'field','OFFICE-14':'office14'
}
const checkTap=(test,digest,n,reviewed)=>{
 assert.equal(rawHash(test.tap),digest)
 ensure(time(test.recorded_at)<time(reviewed),'Test after review')
 ensure(Number.isSafeInteger(n)&&n>0,'Empty suite')
 const names=[...test.tap.matchAll(/^ok (\d+) - (.+)$/gm)]
 assert.equal(names.length,n)
 names.forEach((item,i)=>assert.equal(Number(item[1]),i+1))
 assert.doesNotMatch(test.tap,/^not ok |^Bail out!|# (?:SKIP|TODO)/m)
 for(const [key,value] of Object.entries({tests:n,pass:n,fail:0,cancelled:0,skipped:0,todo:0})){
   assert.deepEqual(test.tap.split('\n').filter(row=>row.startsWith('# '+key+' ')),['# '+key+' '+value])
 }
 return names.map(x=>x[2])
}

function chain({ticket,source,artifact,reviewer,testDigest,reviewDigest,previewDigest,count,at,reviewed,previewed,issued,scope,notes}){
 isHash(source)
 if(artifact!==null)isHash(artifact)
 ensure(time(at)<time(reviewed)&&time(reviewed)<time(previewed)&&time(previewed)<time(issued),'Invalid approval order')
 const events=[]
 const identity={ticket,manifest_sha256:pin,source_sha256:source,worker_sha256:artifact}
 for(const [event,timestamp,proof_sha256] of [['test_pass',at,testDigest],['review_checked',reviewed,reviewDigest],['preview_pass',previewed,previewDigest],['technical_receipt',issued,hash({identity,scope,reviewer,count,notes})]]){
   isHash(proof_sha256)
   const row={event,timestamp,...identity,proof_sha256,previous_sha256:events.at(-1)?.event_sha256??null}
   events.push({...row,event_sha256:hash(row)})
 }
 return {ticket,scope,reviewer,tests:count,notes,events,receipt_sha256:events.at(-1).event_sha256}
}

function functional(ticket,p,tests){
 const text=tests.join('\n')
 if(ticket==='LEDGER-01'){
   assert.deepEqual(p.tsv,{rows:[],errors:['COLUMN_COUNT:3']})
   assert.deepEqual(p.ledger_display.slice(0,2),['٧٩٥٫٠٠','٥٫٠٠'])
   assert.match(p.ledger_display[2],/صافي المركز[^٠-٩]*٨٠٠٫٠٠/)
   assert.match(text,/cash_advance/)
 }else if(ticket==='QA-01'){
   assert.deepEqual(p.requests,[['/api/registry','GET']])
   assert.match(text,/Isolated preview explains unavailable live checks/)
 }else if(ticket==='FIN-01'){
   assert.match(p.display,/USD 63\.76 · SAR 1\.00/)
   assert.deepEqual(p.requests,[])
   assert.match(text,/FIN-01 conflicts/)
 }else if(ticket==='FIELD-01'){
   assert.deepEqual(p.result,{state:'ambiguous',shipmentId:null,count:2,posted:false})
 }else if(ticket==='FARMS-01'){
   assert.deepEqual(p.result,{count:2,hasPair:true,overlap:true,posted:false})
   assert.match(text,/FARMS-01 order invariance, empty/)
 }else if(ticket==='HOME-01'){
   assert.equal(p.private_data_count,0)
   assert.match(text,/HOME-01 private event cannot cross/)
 }else if(ticket==='HUB-01'){
   assert.match(text,/Simulated n8n .*isolates account data/)
   assert.match(text,/Anonymous, third account and cross-site mutation are denied/)
 }else{
   assert.deepEqual(p.draft_retry_and_reopen,[true,1])
   assert.equal(new Set(p.templates.map(t=>t.template)).size,12)
   assert.equal(p.templates.length,12)
   for(const t of p.templates){isHash(t.docx_sha256);isHash(t.pdf_sha256);ensure(t.pages>0,'Empty PDF')}
 }
}

function assemble(issued){
 const raw=readFileSync(input)
 assert.equal(rawHash(raw),pin,'Suite changed')
 const {reports,tests,source_files}=JSON.parse(raw)
 const get=k=>{
   const report=reports[k]
   assert.equal(rawHash(JSON.stringify(report.data,null,2)+'\n'),report.sha256,k)
   return report.data
 }
 const summary=get('sites/summary'), reviews=get('review-sites'), after=get('after-review')
 assert.equal(after.summary_sha256,reports['sites/summary'].sha256)
 assert.equal(after.review_independent_of_runner,true)
 assert.equal(after.tested,9)
 assert.equal(after.passed,9)
 assert.deepEqual(Object.keys(reviews).sort(),Object.keys(expected).sort())
 for(const set of [summary.sites,after.sites,source_files])assert.deepEqual(Object.keys(set).sort(),Object.values(expected).sort())
 const chains=[]
 for(const [ticket,name] of Object.entries(expected)){
   const s=summary.sites[name],r=reviews[ticket],p=after.sites[name],t=tests[ticket]
   assert.equal(s.ticket,ticket);assert.equal(p.ticket,ticket)
   assert.equal(hash(source_files[name]),s.source_sha256)
   assert.match(s.base_commit,/^[0-9a-f]{40}$/)
   if(s.patch){
     assert.equal(s.patch,'patches/'+name+'.patch')
     assert.equal(rawHash(readFileSync(new URL('../site-patches/'+name+'.patch',import.meta.url))),s.patch_sha256)
     assert.equal(s.patch_reapplied_exact,true)
   }else assert.equal(s.base_tree_sha256,s.source_sha256)
   for(const k of ['source_sha256','worker_sha256']){
     isHash(s[k]);assert.equal(s[k],r[k]);assert.equal(r[k],p[k])
   }
   assert.equal(r.event,'review_checked');assert.equal(r.decision,'PASS')
   assert.equal(r.reviewer_id,'sector-independent')
   assert.equal(r.deployment_approved,false)
   assert.deepEqual(r.suite,s.suite)
   const n=s.suite.pass
   assert.equal(r.tap_sha256,s.tap_sha256)
   const cases=checkTap(t.author,s.tap_sha256,n,r.timestamp)
   assert.deepEqual(checkTap(t.reviewer,r.independent_tap_sha256,n,r.timestamp),cases)
   assert.equal(r.independent_rebuilt_worker_sha256,p.independent_rebuild.worker_sha256)
   const identical=r.independent_rebuilt_worker_sha256===s.worker_sha256
   assert.equal(identical,r.worker_reproducible)
   assert.equal(identical,p.independent_rebuild.identical_worker)
   // An independent rebuild is never substituted for the reviewed and previewed worker.
   if(!identical){
     assert.equal(ticket,'FIN-01')
     assert.equal(p.independent_rebuild.uuid_occurrences,4)
   }
   ensure(time(r.timestamp)<time(after.started_at_utc)&&time(after.started_at_utc)<time(p.finished_at_utc)&&time(p.finished_at_utc)<=time(after.finished_at_utc),'Preview chronology')
   assert.equal(p.verified_before_and_after,true)
   assert.equal(rawHash(JSON.stringify(p.preview,null,2)),p.preview_sha256)
   assert.equal(p.preview.passed,true);assert.equal(p.preview.http,200)
   assert.deepEqual(p.preview.page_errors,[]);assert.equal(p.preview.external_allowed,0)
   functional(ticket,p.preview,cases)
   const notes={base_commit:s.base_commit,patch_sha256:s.patch_sha256??null,independent_tap_sha256:r.independent_tap_sha256,independent_binary_identical:identical,independent_worker_sha256:r.independent_rebuilt_worker_sha256}
   if(ticket==='OFFICE-14'){
     assert.equal(s.matches_archived_artifact_and_build,true)
     assert.equal(s.build,'65e445b679524cf10a5a7f936523a7c8a9ba124cd25ec95639d4e657487e5e26')
   }
   chains.push(chain({ticket,source:s.source_sha256,artifact:s.worker_sha256,reviewer:r.reviewer_id,
    testDigest:s.tap_sha256,reviewDigest:hash(r),previewDigest:p.preview_sha256,count:n,
    at:t.author.recorded_at,reviewed:r.timestamp,previewed:p.finished_at_utc,issued,
    scope:ticket==='OFFICE-14'?'HISTORICAL_V14_LOCAL':ticket==='HUB-01'?'LOCAL_HUB_SIMULATED_TRANSPORT':'LOCAL_SITE',notes}))
 }
 const r=get('review-sector'),p=get('preview-sector'),t=tests['E2E-23'].reviewer
 assert.equal(r.ticket,'E2E-23');assert.equal(p.ticket,r.ticket)
 assert.equal(r.stage,'review_checked');assert.equal(r.decision,'ACCEPT')
 assert.notEqual(r.reviewer,r.implementation)
 assert.equal(hash(p.manifest),p.source_sha256)
 assert.equal(p.source_sha256,r.source_sha256)
 const verified={}
 for(const [relative,digest] of Object.entries(p.manifest)){
    const file=new URL(relative,new URL('autonomy/sectors/',root))
    ensure(file.href.startsWith(root.href),'Invalid sector path')
    assert.equal(rawHash(readFileSync(file)),digest)
    verified[file.href.slice(root.href.length)]=digest
 }
 assert.deepEqual(verified,r.files)
 const names=checkTap(t,r.tests.tap_sha256,r.tests.passed,r.timestamp)
 ensure(names.some(s=>s.startsWith('E2E-23 links field to cycle')),'Missing E2E test')
 assert.deepEqual(p.localPreview,{own:200,foreign:403})
 assert.deepEqual(r.checks.agriculture,p.payload)
 assert.equal(p.payload.synthetic,true);assert.equal(p.payload.external_calls,0)
 assert.equal(hash(p.payload.result),p.payload.output_sha256)
 assert.deepEqual(p.payload.result.trace,['field','cycle','water','seed','lab-1'])
 chains.push(chain({ticket:r.ticket,source:p.source_sha256,artifact:null,reviewer:r.reviewer,
   testDigest:r.tests.tap_sha256,reviewDigest:reports['review-sector'].sha256,previewDigest:reports['preview-sector'].sha256,count:r.tests.passed,
   at:t.recorded_at,reviewed:r.timestamp,previewed:p.timestamp,issued,scope:'LOOPBACK_SYNTHETIC_FARM_JOURNEY_ONLY',
   notes:{runtime:'Node source, no compiled worker',external_calls:0,physical_device:false,production_database:false,invoice_posted:false}}))
 return {format:'hrb.local.acceptance.v1',issued_at:issued,manifest_sha256:pin,
   scope:'Isolated code and preview only. No GitHub CI, n8n live event, release authorization or deployment.',
   technical_receipts_local:chains.length,n8n_live_updates:0,production_approvals:0,
   current_site_tests:chains.filter(x=>x.ticket!=='E2E-23'&&x.ticket!=='OFFICE-14').reduce((n,s)=>n+s.tests,0),
   historical_site_tests:summary.historical_passed,sector_suite_tests:r.tests.passed,
   pending:['CI-76'],chains}
}
export function verify(proof=JSON.parse(readFileSync(stored))){
 ensure(time(proof.issued_at)<=Date.now(),'Future receipt')
 const exact=assemble(proof.issued_at)
 assert.deepEqual(proof,exact)
 return exact
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 if(process.argv[2]==='--issue-local'){
   const next=assemble(new Date().toISOString())
   writeFileSync(stored,JSON.stringify(next,null,2)+'\n',{flag:'wx'})
 }
 const proof=verify()
 console.log(JSON.stringify({verified_local:proof.technical_receipts_local,suite:pin,pending:proof.pending,n8n_live_updates:0,production_approvals:0}))
}
