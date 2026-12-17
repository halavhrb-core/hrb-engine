// node check30.mjs closure30.json workflow-upstream.json.archive tables.json
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {createHash} from 'node:crypto'
import {expected,hash,upgrade,verifiedBindings} from './upgrade30.mjs'

import {isolatedEvents} from '../acceptance/project-office.mjs'
const [output,original,tablesFile]=process.argv.slice(2)
assert(original&&tablesFile,'Pinned workflow and four-table archive are required')
const archived=readFileSync(tablesFile)
const link=isolatedEvents(archived)
assert.deepEqual(link.links.map(x=>x.binding),verifiedBindings)
const raw=readFileSync(output)
assert.equal(hash(raw),'2131663bd1915651b8d76fe4b40e1506ebf56431a880a12c48a6b4fd0f22a4b3','Unrecognized offline code')
const flow=JSON.parse(raw)
const tests=[]
const test=(name,run)=>{run();tests.push(name)}
const now=Date.parse('2026-12-17T09:00:00.000Z')
const date=offset=>new Date(now+offset).toISOString()
if(original)test('pinned upstream, byte-exact regeneration, modified source rejected',()=>{
 const b=readFileSync(original)
 assert.equal(hash(b),expected)
 assert.deepEqual(flow,upgrade(b))
 assert.throws(()=>upgrade(Buffer.concat([b,Buffer.from(' ')])),/UNRECOGNIZED/)
})
test('no active timers credentials or remote requests',()=>{
 assert.equal(flow.nodes.length,30)
 assert.equal(flow.active,false)
 assert(!flow.id&&!flow.versionId&&!flow.meta)
 assert.equal(flow.settings.availableInMCP,false)
 const names=new Set()
 let http=0
 for(const [i,n] of flow.nodes.entries()){
  assert(!n.credentials&&!n.retryOnFail)
  if(n.type.endsWith('scheduleTrigger'))assert(n.disabled)
  if(n.type.endsWith('dataTable'))names.add(n.parameters.dataTableId.value)
  if(n.type.endsWith('httpRequest')){
   const target=new URL(n.parameters.url)
   assert.equal(target.origin,'http://127.0.0.1:'+(i===26||i===27?'4280':'4279'))
   assert.equal(n.parameters.options.redirect.redirect.followRedirects,false)
   http++
  }
  if(n.type.endsWith('.code'))assert(!/\bfetch\s*\(|\baxios\b|httpRequest\(/.test(n.parameters.jsCode))
 }
 assert.equal(http,7)
 assert.equal(names.size,5)
 assert(names.has('LOCAL_HRB_Release_Parity'))
})
function vm(){
 const cache={}
 const input=rows=>({first:()=>rows[0],all:()=>rows})
 const items=data=>data.map(json=>({json}))
 function set(i,data){cache[flow.nodes[i].name]=items(data)}
 function run(i,data){
  const code=flow.nodes[i].parameters.jsCode
  const result=runInNewContext('(function(){'+code+'\n})()',{
   $input:input(items(data)),$:name=>input(cache[name]),$execution:{id:'replay'},
   $now:{toISO:()=>date(0)},require:name=>{assert.equal(name,'crypto');return {createHash}}
  },{timeout:700,contextCodeGeneration:{strings:false,wasm:false}})
  const output=JSON.parse(JSON.stringify(result.map(x=>x.json)))
  set(i,output)
  return output
 }
 return {set,run}
}
const proof=JSON.parse(archived).find(t=>t.name==='HRB_Dev_Proof').rows.find(p=>p.ticket==='OFFICE-14')
const linked=link.projected.filter(x=>x.ticket===proof.ticket)
const makeLog=p=>['open','test_pass','review_checked','preview_pass','technical_receipt'].map((event,i)=>({
 id:i+1,event,ticket:p.ticket,area:p.area,priority:0,sha:p.sha,version:Number(p.version),summary:'Isolated',acceptance:'Offline receipts',
 proof:i===1?'tap-'+p.report:i>1?linked[i-2].proof:'event-'+i,checks:i===1?Number(p.total):0
}))
function cycle({log=makeLog(proof),proofs=[proof],build=proof.build,old=[],tamper=false}={}){
 const {set,run}=vm()
 set(3,[{state:'started'}]);set(5,[{build}]);set(24,[{ok:true,services:132}])
 run(7,log)
 const tasks=run(9,proofs)
 const plan=run(11,old)[0].list
 const persisted=structuredClone(plan.map(r=>r.doc))
 if(tamper)persisted[0].state='corrupted'
 const result=run(16,persisted)[0],report=JSON.parse(result.details)
 assert.equal(report.technicalClose+Number(result.pending),plan.length)
 return {plan,report,tasks,verify:JSON.parse(plan[0].doc.verify)}
}
const ok=cycle()
test('matched TAP through technical receipt keeps independent technical and build states',()=>{
 assert.equal(ok.verify.closureState,'closed')
 assert.equal(ok.verify.buildState,'verified-build')
 assert.equal(ok.report.technicalClose,1)
 assert.equal(ok.report.matched,1)
 assert.equal(cycle({old:[ok.plan[0].doc]}).plan[0].changed,false)
 assert.throws(()=>cycle({tamper:true}))
})
test('different preview build cannot override technical closure',()=>{
 const x=cycle({build:'8'.repeat(64)})
 assert.equal(x.report.technicalClose,1)
 assert.equal(x.report.matched,0)
 assert.equal(x.verify.buildState,'different-build')
})
for(let n=2;n<=5;n++)test('reject unlinked TAP at stage '+n,()=>{
 const log=makeLog(proof).slice(0,n)
 log[1].proof='tap-'+'e'.repeat(64)
 const x=cycle({log})
 assert.equal(x.report.technicalClose,0)
 assert.equal(x.tasks[0].passed,false)
 assert.equal(x.tasks[0].verdict,'unlinked')
})
test('missing proof cannot close and irrelevant release cannot shadow evidence',()=>{
 const x=cycle({proofs:[]})
 assert.equal(x.report.technicalClose,0)
 assert.equal(x.verify.closureState,'proof-required')
 assert.equal(cycle({proofs:[proof,{...proof,id:22,sha:'0'.repeat(40)}]}).report.technicalClose,1)
})
for(const [key,bad] of Object.entries({sha:'0'.repeat(40),version:'15',report:'',build:'',artifact:'',checks:'{}',total:'24',passed:'23',failed:'1',skipped:'1'}))
 test('reject invalid '+key,()=>assert.equal(cycle({proofs:[{...proof,[key]:bad}]}).report.technicalClose,0))
test('version mismatch or later failure invalidates closure',()=>{
 const log=makeLog(proof)
 assert.equal(cycle({log:[...log,{...log[1],event:'reopen',proof:'again',id:6}]}).report.technicalClose,0)
 log[3].version++
 assert.equal(cycle({log}).report.technicalClose,0)
})
test('CI requires linked TAP and five jobs plus a run reference',()=>{
 const p={...proof,ticket:'CI-76',area:'platform',total:'5',passed:'5',checks:JSON.stringify({names:['a','b','c','d','e']})}
 assert.equal(cycle({proofs:[p],log:makeLog(p)}).report.technicalClose,0)
 const ci=cycle({proofs:[{...p,reference:'github-run-123'}],log:makeLog(p)})
 assert.equal(ci.tasks[0].verdict,'unverified-chain')
 assert.equal(ci.report.technicalClose,0)
})
test('competing records cannot replace evidence for the same revision',()=>{
 for(const proofs of [[proof,{...proof,id:91,failed:'1'}],[{...proof,id:90,artifact:'a'.repeat(64)},proof]]){
  const x=cycle({proofs})
  assert.equal(x.report.technicalClose,0)
  assert.equal(x.tasks[0].verdict,'ambiguous-proof')
 }
})
for(const idx of [2,3,4])test('changed event binding rejected at index '+idx,()=>{
 const log=makeLog(proof)
 log[idx].proof='local-'+'1'.repeat(64)
 const x=cycle({log})
 assert.equal(x.report.technicalClose,0)
 assert.equal(x.tasks[0].verdict,'unverified-chain')
})
test('changing the artifact or the report and its log reference together never authorizes closure',()=>{
 for(const p of [{...proof,artifact:'8'.repeat(64)},{...proof,report:'9'.repeat(64)}]){
  const x=cycle({log:makeLog(p),proofs:[p]})
  assert.equal(x.report.technicalClose,0)
  assert.equal(x.tasks[0].verdict,'unverified-chain')
 }
})
test('ticket-specific minimums include 27 office, 30 ledger and 15 registry checks',()=>{
 for(const [ticket,area] of [['OFFICE-01','office'],['LEDGER-01','ledger'],['QA-01','registry']]){
  const sample={...proof,ticket,area}
  if(area!=='office')Object.assign(sample,{total:'1',passed:'1',checks:JSON.stringify({names:[ticket]})})
  const x=cycle({log:makeLog(sample),proofs:[sample]})
  assert.equal(x.tasks[0].verdict,'insufficient-tests')
  assert.equal(x.report.technicalClose,0)
 }
})
function parity(age=-1000,missing=false,corrupt=false){
 const {set,run}=vm()
 const bound=JSON.parse(flow.nodes[29].parameters.jsCode.match(/^const bound=(\[.*\]);/)[1])
 const tasks=[],evidence=[]
 const report={...ok.report,web:{ok:true,services:132}}
 set(16,[{details:JSON.stringify(report)}])
 for(const [i,b] of bound.entries()){
  const file='sample '+i,source=hash('src'+i),fileHash=hash(file),build=hash('build'+i)
  const ticket=i?'LEDGER-01':'OFFICE-14'
  const receipt={...b,id:i+1,branch:'main',head:proof.sha,deployed:proof.sha,state:'succeeded',deployment:'appgdep_unit',source,fileHash,build,receipt:proof.report,artifact:proof.artifact,version:'14',suite:'25',createdAt:date(-1),
   sourceCreatedAt:missing?undefined:date(age),reference:JSON.stringify({ticket,siteVersion:b.project+'~unit',mcp:{source,build,site:b.app,count:132}})}
  if(corrupt)receipt.repo='wrong'
  evidence.push(receipt)
  tasks.push({ticket,passed:true,area:b.app,sha:proof.sha,version:14,match:'matched',detail:{report:proof.report,artifact:proof.artifact,source,build,total:'25'}})
  set(i?26:25,[i?{error:{status:401}}:{schema:1,app:b.app,asset:fileHash,source,build}])
  set(i?27:23,[i?{error:{status:401}}:{data:file}])
 }
 set(9,tasks)
 const output=run(29,evidence)[0]
 assert.equal(output.offlineReplay,true)
 const actual=JSON.parse(output.details)
 assert.equal(actual.technicalClose,1)
 assert.equal(actual.matched,1)
 assert.equal(actual.publish,false)
 assert.equal(actual.liveMatched,0)
 assert.equal(actual.allReleaseChecks,false)
 return actual
}
test('separate offline parity and original negative controls',()=>{
 const x=parity()
 assert.equal(x.parityMatched,2)
 assert(x.parity.every(p=>p.offlineReplay&&!p.direct&&p.negativeCases===6))
 assert.equal(parity(-1000,false,true).parityMatched,0)
})
test('restored timestamp does not renew old evidence, missing or future evidence',()=>{
 for(const x of [parity(-86400000),parity(1000),parity(-1000,true)])
  assert(x.parity[1].issues.includes('REFRESH_AUTHENTICATED_EVIDENCE'))
})
let privateReplay
if(tablesFile)test('private log baseline read-only projection',()=>{
 const tables=JSON.parse(readFileSync(tablesFile))
 const get=name=>tables.find(t=>t.name===name).rows
 const x=cycle({log:get('HRB_Development_Log'),proofs:get('HRB_Dev_Proof'),old:get('HRB_Dev_Docs'),build:''})
 privateReplay={checked:x.report.checked,technicalClose:x.report.technicalClose,localPassed:x.report.localPassed}
 assert.equal(x.report.checked,11)
 assert.equal(x.report.technicalClose,0)
})
console.log(JSON.stringify({source_sha256:expected,output_sha256:hash(raw),scope:'Offline code nodes 7,9,11,16,29. Synthetic parity controls.',pass:tests.length,failed:0,skipped:0,active:false,privateReplay,tests},null,2))
