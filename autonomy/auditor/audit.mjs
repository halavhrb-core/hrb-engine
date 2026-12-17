// Read-only review of the archived synthetic R2 rehearsal. No database or provider access.
import {createHash} from 'node:crypto'
import {readFileSync, realpathSync, lstatSync, existsSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {isDeepStrictEqual} from 'node:util'

const workflow='../integrations/n8n/workflows/hrb-private-agents-and-runtime.json'
const manifest=['run.mjs','install.sql','sectors/fixtures.mjs','../integrations/n8n/scripts/operation-guard.sql',
 'sectors/index.mjs','sectors/primitives.mjs','sectors/knowledge.json','sectors/commerce.mjs','sectors/field.mjs',
 'sectors/operations.mjs','transport/receipt.mjs','../config/source-bound-agents.json','../config/orchestration-workspace.json',
 '../shared/office-services.mjs','../shared/office-readiness.mjs','../shared/resident-investment-readiness.mjs',workflow]
const runtime='4c6979d3543f68797bc9dc48500c6207addab891f8c1f492d99ffb4bb6fc19de'
const worker='9401c320551a4533a84fbaec3a3f4ecbb57725aea6d80b1c8843e55de4598769'
// The archive pin also covers opaque execution IDs, timestamps and original file bytes.
// Semantic checks below must pass independently before accepting a matching pin.
const archive='bfe71d3e27625e8a9420330802ac5dcfb5286a6dfab8626047ed5bbf6c1b0d59'
const dailyArchive='340aef0aac41365924ae64e38653c07f1ee87d538f1b5cf70e84810a590fae6e'
const day='2026-12-17', tenant='lab-a', reviewer='quality-review'
const sha=x=>createHash('sha256').update(typeof x==='string'||Buffer.isBuffer(x)?x:JSON.stringify(x)).digest('hex')
const need=(ok,code)=>{if(!ok)throw Error(code)}
function bytes(dir,file){
 const p=resolve(dir,file)
 const s=lstatSync(p)
 need(s.isFile()&&realpathSync(p)===p&&s.size<=4*1024*1024,'UNSAFE_FILE')
 return readFileSync(p)
}
const unique=(xs,n)=>xs.length===n&&new Set(xs).size===n
const ident=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(x)
const eq=(x,y,reason)=>need(isDeepStrictEqual(x,y),reason)
function inspect(x){
 if(x===null||typeof x!=='object')return
 for(const [key,v] of Object.entries(x)){
  if(/^(tenant|organization|org|workspace)(_?id|_?ref)?$/i.test(key))need(v===tenant,'FOREIGN_SCOPE')
  if(/^(external_calls|paid_calls|external_cost_sar|cloud_calls|externalCalls)$/i.test(key))need(v===0,'EXTERNAL_USAGE')
  need(!['__proto__','constructor','prototype'].includes(key),'INVALID_KEY')
  inspect(v)
 }
}
export async function audit(batchDir,repositoryDir,requireDaily=false){
 const repo=realpathSync(repositoryDir), batch=realpathSync(batchDir)
 const src=name=>bytes(repo+'/autonomy',name)
 const build=sha(manifest.map(f=>[f,sha(src(f))]))
 need(build===runtime&&sha(src('../scripts/hrb-coordinator.py'))===worker,'CODE_DRIFT')
 const ids=JSON.parse(src('../config/source-bound-agents.json')).agents.filter(x=>x.enabled&&x.private_owner_only).map(x=>x.id)
 const specialists=JSON.parse(src('../config/orchestration-workspace.json')).specialists.map(x=>x.agent_id)
 need(unique(ids,29)&&unique(specialists,28)&&ids.includes(reviewer)&&ids.includes('coordinator')&&
  specialists.every(id=>id!=='coordinator'&&ids.includes(id)),'REGISTRY')
 const profile=JSON.parse(src('sectors/knowledge.json'))
 need(profile[reviewer].operation==='review'&&Object.keys(profile).length===29,'NO_REVIEWER')
 // Only import pinned, pure sector code. Do not import or invoke run.mjs or the coordinator.
 const {fixture,execute}=await import(pathToFileURL(resolve(repo,'autonomy/sectors/index.mjs')))
 const pins=[]
 const [rows,exec,c,first,repeat]=['n8n-batch','n8n-executor','coordinator','first','repeat'].map(name=>{
  const raw=bytes(batch,name+'.json');pins.push([name,sha(raw)]);return JSON.parse(raw)
 })
 const hasDaily=existsSync(resolve(batch,'daily-batch.json'))||existsSync(resolve(batch,'daily-readback.json'))
 need(!requireDaily||hasDaily,'DAILY_REQUIRED')
 let db,readback
 if(hasDaily){
  ;[db,readback]=['daily-batch','daily-readback'].map(name=>{
   const raw=bytes(batch,name+'.json');pins.push([name,sha(raw)]);return JSON.parse(raw)
  })
  need(db.length===29,'DAILY_ROW_COUNT')
  inspect([db,readback])
 }
 inspect([rows,exec,c,first,repeat])
 eq(exec.concurrency,{sent:12,accepted:1,duplicates:11},'CONCURRENCY')
 eq([exec.workflow_sha256,exec.mode,exec.rejected,exec.batch,exec.replays,exec.operations,exec.verify_output_sha256,
  exec.missing,exec.duplicate_executions],[sha(src(workflow)),'executor',403,29,29,841,841,0,0],'WORKFLOW_RECEIPT')
 const {record_sha256, ...record}=c
 need(record_sha256===sha(record),'RECORD_DIGEST')
 const {receipts,...head}=c
 eq(first,head,'DAY_FIRST')
 eq(repeat,{...head,replay:true,dispatched_this_run:0},'DAY_REPEAT')
 eq([c.day,c.build,c.status,c.count,c.operations,c.mode,c.synthetic,c.scope,c.external_calls,c.live_business_execution,
  c.agent_id,c.specialist_count,c.replay,c.dispatched_this_run,c.worker_sha256,c.automatic_tool_scope,c.business_execution],
  [day,build,'SUCCEEDED',29,841,'ISOLATED_SYNTHETIC',true,'LOCAL_COMPUTATION',0,false,'coordinator',28,
  false,29,worker,['execute_approved_local_batch'],true],'DAY_SCOPE')
 eq(exec.summary,{day,build,status:'SUCCEEDED',count:29,operations:841,receipts},'DAY_AGREEMENT')
 need(receipts.length===29&&rows.length===29,'ROW_COUNT')
 const operations=[],executions=[],daily=[],proofs=[]
 let denied=0
 for(let i=0;i<29;i++){
  const id=ids[i],r=rows[i],p=r.receipt,q=receipts[i],rid='lab-'+id,did='daily-'+day+'-'+id
  need(q.agent_id===id&&q.request_id===did&&ident(q.execution_id),'DAY_IDENTITY')
  need(r.request_id===rid&&r.agent_id===id&&ident(r.execution_id)&&p.execution_id===r.execution_id&&
   p.agent_id===id&&p.request_id===rid&&p.final===true&&r.answer_status==='ANSWERABLE'&&r.status==='SUCCEEDED','RECEIPT_IDENTITY')
  executions.push(r.execution_id,q.execution_id)
  need(p.synthetic===true&&p.scope==='LOCAL_COMPUTATION'&&p.external_calls===0&&p.build===build,'RECEIPT_SCOPE')
  need(new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date(p.at))===day,'WRONG_DAY')
  if(hasDaily){
   const t=db[i],h=t.receipt
   need(t.request_id===did&&t.agent_id===id&&t.execution_id===q.execution_id&&h.execution_id===q.execution_id&&
    h.agent_id===id&&h.request_id===did&&h.final===true&&t.answer_status==='ANSWERABLE'&&t.status==='SUCCEEDED','DAILY_IDENTITY')
   need(h.synthetic===true&&h.scope==='LOCAL_COMPUTATION'&&h.external_calls===0&&h.build===build,'DAILY_SCOPE')
   need(new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Riyadh'}).format(new Date(h.at))===day,'DAILY_DATE')
   inspect(JSON.parse(t.answer))
   need(h.children.length===29,'DAILY_SLOTS')
  }
  const inputs=Array.from({length:29},(_,n)=>fixture(id,n)),answers=JSON.parse(r.answer)
  inspect(inputs);inspect(answers)
  need(unique(inputs.map(sha),29)&&p.children.length===29&&Array.isArray(answers)&&answers.length===29,'SLOTS')
  const source=sha(inputs),knowledge=sha(profile[id]),outputs=[]
  for(let n=0;n<29;n++){
   const a=inputs[n], child=p.children[n],token=sha([tenant,rid,id,n])
   need(a.tenantId===tenant&&a.synthetic===true,'INPUT_SCOPE')
   try{execute(id,a,{tenantId:'lab-b'})}catch(e){if(e.message==='TENANT_MISMATCH')denied++;else throw e}
   const result=execute(id,a,{tenantId:tenant})
   need(result.external_calls===0&&result.synthetic===true&&result.tenantId===tenant,'REPLAY_SCOPE')
   need(invariant(profile[id].operation,a,result.result),"INVARIANT_"+profile[id].operation.toUpperCase())
   const output=sha(result.result)
   need(sha(answers[n])===output,'OUTPUT_REPLAY')
   eq(child,{operation_id:token,agent_id:id,operation:profile[id].operation,status:'SUCCEEDED',input_sha256:sha(a),
    output_sha256:output,source_sha256:source,knowledge_sha256:knowledge},'CHILD_BINDING')
   const dailyKey=sha([tenant,did,id,n])
   if(hasDaily)eq(db[i].receipt.children[n],{...child,operation_id:dailyKey},'DAILY_CHILD_BINDING')
   outputs.push(result.result);operations.push(token);daily.push(dailyKey)
  }
  need(JSON.stringify(outputs)===r.answer,'NONCANONICAL_ANSWER')
  if(hasDaily)need(JSON.stringify(outputs)===db[i].answer,'DAILY_OUTPUT_REPLAY')
  proofs.push(sha([id,knowledge,source,sha(outputs),sha(p.children),hasDaily?sha(db[i].receipt.children):null]))
 }
 need(denied===841,'ISOLATION')
 need(unique(executions,58)&&unique([...operations,...daily],1682),'DUPLICATE')
 need(sha(daily.sort())===c.operations_sha256,'DAY_OPERATION_KEYS')
 if(hasDaily){
  eq(readback,{scope:'ISOLATED_POSTGRESQL_LAB',at:readback.at,day,build,sourceRows:29,executionIds:29,
   acceptedOperations:841,uniqueAttempts:29,verifiedInputs:841,verifiedAnswers:841,synthetic:true,
   productionRelease:false,verifiedDailyBuffer:sha(db),guardSet:sha(daily)},'DAILY_READBACK')
  // hrb-coordinator.py receives PostgreSQL-replayed results with replayed=true.
  const report={results:db.map(row=>({...row,replayed:true})),day,build,mode:'ISOLATED_SYNTHETIC',summary:exec.summary}
  need(sha(report)===c.evidence_sha256,'DAILY_REPORT_DIGEST')
 }
 need(sha(pins)===(hasDaily?dailyArchive:archive),'ARCHIVE_DRIFT')
 return {agent_id:reviewer,scope:hasDaily?'R3_ARCHIVE_ONLY':'R2_ARCHIVE_ONLY',day,build,archive_sha256:sha(pins),coordinator_sha256:worker,
  knowledge_sha256:sha(profile[reviewer]),review_logic_sha256:sha(readFileSync(new URL(import.meta.url))),
  evidence_root:sha(proofs),explicit_batch:{agents:29,requests:29,outputs_recomputed:841,inputs_recomputed:841,
  source_bindings:841,knowledge_bindings:841,business_invariants:841,foreign_tenant_rejections:denied,observed_foreign_fields:0,reported_external_calls:0},
  daily_summary:{matched_identifiers:29,reconstructed_operation_keys:841,repeat_dispatches:repeat.dispatched_this_run,
   daily_raw_answers_recovered:hasDaily,verified_daily_outputs:hasDaily?841:0,coordinator_report_digest_matched:hasDaily},unique_executions_across_both_runs:58,decision:'ACCEPT_ISOLATED_REHEARSAL',
  production_decision:'REJECT',reason:'SYNTHETIC_INPUTS',deployment_approved:false,github_review:false}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{
  need(process.argv.length===4||(process.argv.length===5&&process.argv[4]==='--daily'),'USAGE_BATCH_DIR_REPOSITORY_DIR')
  const payload=await audit(process.argv[2],process.argv[3],process.argv[4]==='--daily')
  const receipt={...payload,observed_at:new Date().toISOString()}
  console.log(JSON.stringify({...receipt,receipt_sha256:sha(receipt)},null,2))
 }catch(e){
  console.error(JSON.stringify({agent_id:reviewer,decision:'REJECT',deployment_approved:false,
   reason:/^[A-Z_]+$/.test(e.message)?e.message:'INVALID_EVIDENCE'}))
  process.exitCode=1
 }
}

// Independent invariants for the archived fixtures. Equality to a replay alone
// cannot rule out a calculation error shared by both runs.
function invariant(op,x,y) {
 switch(op){
 case 'releaseCheck':return y.aligned&&y.restored&&y.action==='HEALTHY'&&!y.productionChange
 case 'advanceLedger':return y.cash===x.entries[0].amount-120500&&y.receivable===500&&
  y.cashPlusReceivables===y.cash+500&&Object.values(y.balances).reduce((a,b)=>a+b,0)===0&&!y.posted
 case 'prepareOffice':return y.catalogue.services===40&&y.catalogue.rules===9&&!y.submitted&&
  !y.quote.paymentAuthorized&&!y.quote.governmentVerified&&y.quote.totalHalalas===(Number(x.quote.government)+10)*100
 case 'shipmentProof':return y.shipment===x.shipment.id&&y.trip===x.trip.id&&y.evidence===x.receipts[0].sha256&&y.pieces===x.shipment.pieces
 case 'routePlan':return !y.assigned&&y.selected.id==='b'&&y.selected.cost===x.routes[1].km*25+50
 case 'vehicleCheck':return y.vehicle===x.vehicle&&y.ready&&x.capacity>=x.load&&x.serviceAt>x.odometer
 case 'partMovement':return y.available===x.opening+x.moves[0].qty-x.moves[1].qty&&y.available>=0
 case 'stockIntegrity':return y.adjustment===x.count-y.expected&&y.variance==='SHORTAGE'&&!y.posted
 case 'procurement':return y.offers.length===3&&y.preferred.total===115*x.qty+10&&!y.orderPlaced
 case 'freshness':return y.available===x.lots[0].qty-1&&y.lots[1].status==='QUARANTINE'&&y.available+y.reorder===x.target
 case 'recipeCost':return y.cost===70*x.goodUnits+55&&y.finishedQty===x.finishedQty+x.goodUnits
 case 'batchBalance':return y.available+y.quarantined+y.waste===x.input
 case 'distribution':return y.onHand===x.counted&&y.outstanding===y.gross-y.collected&&y.sold+y.returns+y.onHand===x.loaded
 case 'farmJourney':return y.cost===x.inputs[0].qty*100+560&&y.quantity===x.harvest.gross-x.harvest.tare&&
  isDeepStrictEqual(y.trace,[x.field.id,x.cycle.id,...x.inputs.map(a=>a.id),x.harvest.id])
 case 'cropWindow':return y.ageDays===77&&y.opensIn===Math.max(x.calendar[0].first-77,0)
 case 'waterEnergy':return y.water===x.after.liters-x.before.liters&&y.energy===x.after.wh-x.before.wh&&
  y.overlaps.length===1&&y.alert
 case 'syncReceipt':return y.accepted.length===1&&y.accepted[0].hash===sha(x.events[0].payload)&&y.duplicates.length===1
 case 'priceStudy':return y.offers.length===3&&y.median===120*x.qty+10&&y.saving===x.baseline-115*x.qty-10
 case 'onboarding':return y.member===x.userId&&y.inventory.length===1&&y.inventory[0].item==='SKU'&&y.inventory[0].stock===x.documents[0].stock
 case 'tenantLookup':return y.source===x.record.id&&sha(y.lines.join('\n'))===x.record.sha256&&y.version===x.record.currentVersion
 case 'dashboard':return y.length===1&&y[0].value===x.indicators[0].records[0].value&&y[0].records.length===1
 case 'archiveEvidence':return y.clipDigest===sha(x.archive[0].contents)&&y.frameDigest===sha(x.frame.contents)&&!y.liveStreamVerified
 case 'constructionSurvey':return y.certificate===x.certificate.id&&y.photo===x.photo.sha256&&!y.certified&&!y.paymentAuthorized&&
  Math.abs(y.estimatedProgress-(1+x.photo.pixels[2]/200)/2)<1e-9
 case 'inventoryTransfer':return y.from===x.fromQty-x.qty&&y.to===x.toQty+x.qty&&y.from>=0
 case 'maintenanceOrder':return y.workOrder.state==='OPEN'&&y.mae===x.history.reduce((a,t)=>a+Math.abs(t.actual-t.predicted),0)/2
 case 'payroll':return !y.posted&&y.payable===x.people[0].hours*2200+1000&&y.journal.every(t=>t.debit.wages===t.credit.payable+t.credit.withheld)
 case 'dialogReceipt':return y.messages.length===2&&sha(y.messages[1].content)===x.receipt.answer_sha256&&y.messages[0].id===x.request.id
 case 'review':return x.author!==x.reviewer&&!y.approved&&y.decision==='ELIGIBLE_FOR_REVIEW'
 case 'planProjects':{
  const byID=new Map(y.schedule.map(t=>[t.id,t]))
  return y.schedule.length===28&&byID.size===28&&!y.dispatched&&y.approvalRequired&&x.tasks.every(t=>{
    const z=byID.get(t.id)
    return z&&z.agent===t.agent&&z.resource===t.resource&&z.end-z.start===t.duration&&
     t.requires.every(d=>byID.get(d).end<=z.start)&&y.schedule.every(u=>u.id===z.id||u.resource!==z.resource||u.end<=z.start||u.start>=z.end)
  })
 }
 default:return false
 }
}
