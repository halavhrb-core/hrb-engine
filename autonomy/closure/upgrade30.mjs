import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'

export const expected='a3fb0891e244c1da8be550ca5e2c7a9dadc6674901006323083986c6bf035ff1'
export const hash=bytes=>createHash('sha256').update(bytes).digest('hex')

// Digests of archived evidence joined to independently verified local chains.
// project-office.mjs recomputes these from the pinned delivery archive.
export const verifiedBindings=Object.freeze([
  "392390f7d31944260d88222eb5a593c439d8352a0c15cd11e32da0b2e0a562e1",
  "2116afd0ab39135086aead0cd5c77a0a85b6063c1edee5c6ca983c7dcb28e6db"
])

export function upgrade(raw){
 if(hash(raw)!==expected)throw Error('UNRECOGNIZED_WORKFLOW')
 const {nodes,connections,settings}=JSON.parse(raw)
 if(nodes.length!==30||settings.timezone!=='Asia/Riyadh')throw Error('WORKFLOW_SHAPE')
 function change(index,from,to){
  const p=nodes[index].parameters
  if(typeof p.jsCode!=='string'||p.jsCode.split(from).length!==2)throw Error('UNEXPECTED_NODE_'+index)
  p.jsCode=p.jsCode.replace(from,()=>to)
 }
 // Keep the test event reference independently of later review/preview receipts.
 change(7,'let currentProof=first.proof;', "let currentProof=first.proof,testProof=null,reviewRefs=[];")
 change(7,'previous.add(sha);sha=e.sha;count=0;',`if(e.event==='candidate'&&e.version!=null&&e.version!==version){blocked=true;continue}
        previous.add(sha);sha=e.sha;count=0;testProof=null;reviewRefs=[];`)
 change(7,"} else if(e.event==='suggestion')",`} else if(e.version!=null&&e.version!==version){
        blocked=true;continue;
      } else if(e.event==='suggestion')`)
 change(7,"state='ci';count=0;","state='ci';count=0;testProof=null;reviewRefs=[];")
 change(7,"state='failed';count=0;","state='failed';count=0;testProof=null;reviewRefs=[];")
 change(7,"if (ticket==='CI-76' && (!/^github-run-[1-9][0-9]*$/.test(e.proof) || e.checks < 5))","if(ticket==='CI-76' && e.checks!==5)")
 change(7,"state='review';count=e.checks;","state='review';count=e.checks;testProof=e.proof;reviewRefs=[];")
 change(7,'currentProof=e.proof;',`if(['review_checked','preview_pass','technical_receipt'].includes(e.event))reviewRefs.push(e.proof);
      currentProof=e.proof;`)
 change(7,"technicalClose:state==='closed'","testProof,reviewRefs,receiptReady:state==='closed',technicalClose:false")
 change(7,"Number(a.technicalClose)-Number(b.technicalClose)","Number(a.receiptReady)-Number(b.receiptReady)")
 change(9,'const p=data.filter(x=>x.area===t.area&&x.ticket===t.ticket).sort((a,b)=>b.id-a.id)[0];',`
 const candidates=data.filter(x=>x.area===t.area&&x.ticket===t.ticket&&x.sha===t.sha&&x.version===String(t.version));
 const p=candidates[0];`)
 change(9,"(t.state==='review'&&t.proof!=='tap-'+p.report)","t.testProof!=='tap-'+p.report")
 change(9,'const newer=data.some',`if(verdict==='local-pass'&&t.ticket==='CI-76'&&(!/^github-run-[1-9][0-9]*$/.test(p.reference)||p.total!=='5'))verdict='ci-evidence';
if(candidates.length>1)verdict='ambiguous-proof';
const minimum={'QA-01':15,'LEDGER-01':30,'OFFICE-14':25,'OFFICE-01':27};
if(verdict==='local-pass'&&t.tests<(minimum[t.ticket]||1))verdict='insufficient-tests';
if(verdict==='local-pass'&&t.receiptReady){
 const key=JSON.stringify([p.ticket,p.area,p.sha,p.version,p.report,p.artifact,p.build,p.checks,p.scope,p.suite,p.reference,p.total,p.passed,p.failed,p.skipped,t.testProof,t.reviewRefs]);
 const digest=require('crypto').createHash('sha256').update(key).digest('hex');
 if(!${JSON.stringify(verifiedBindings)}.includes(digest))verdict='unverified-chain';
}
const newer=data.some`)
 change(9,'return {json:{...t,verdict,match,passed,detail}};',`const technicalClose=Boolean(t.receiptReady&&t.state==='closed'&&t.tests>0&&passed&&t.testProof==='tap-'+p.report);
 return {json:{...t,verdict,match,passed,detail,technicalClose}};`)
 change(11,"const checked=t.match",`const closed=t.technicalClose===true && t.state==='closed' && t.passed===true &&
  t.verdict==='local-pass' && t.tests>0 && t.detail?.total===String(t.tests) && t.testProof==='tap-'+t.detail.report;
 const closureState=closed?'closed':t.state==='closed'?'proof-required':t.state;
 const buildState=t.match`)
 change(11,"'verified-local'):t.verdict==='missing'?t.state:'inspect';","'verified-local'):t.verdict==='missing'?'not-tested':'inspect';")
 change(11,"const follow=t.match",`const follow=closed?'اكتملت سلسلة الإقفال الفني في النسخة المعزولة. لا يثبت ذلك النشر.':
   closureState==='proof-required'?'أرفق نتيجة اختبار مطابقة للبصمة والعدد ومعرّف TAP.':t.match`)
 change(11,'JSON.stringify({local:t.verdict','JSON.stringify({closureState,buildState,technicalClose:closed,testProof:t.testProof,offlineReplay:true,local:t.verdict')
 change(11,"'حالة السجل · '+t.status",`'حالة الإقفال · '+(closed?'مغلق فنيًا':closureState==='proof-required'?'الدليل غير مكتمل':t.status)`)
 change(11,'مطابقة النشر · ','مطابقة المعاينة المحلية · ')
 change(11,'[checked,document,verify,t.priority]','[closureState,buildState,document,verify,t.priority]')
 change(11,'state:checked','state:closureState')
 change(16,"const needs=plan.filter(r=>r.doc.state!=='closed');",`function isClosed(r){
 const v=JSON.parse(r.doc.verify);
 return r.doc.state==='closed' && v.closureState==='closed' && v.technicalClose===true &&
  v.log==='closed' && r.passed===true && v.local==='local-pass' &&
  Number.isSafeInteger(v.testsInLog) && v.testsInLog>0 && String(v.testsInLog)===v.total &&
  v.testProof==='tap-'+v.report &&
  [v.report,v.build,v.artifact].every(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x));
}
const needs=plan.filter(r=>!isClosed(r));`)
 change(16,"r=>r.doc.state==='verified-build'","r=>r.passed===true&&JSON.parse(r.doc.verify).buildState==='verified-build'")
 change(16,"plan.filter(r=>r.doc.state==='closed').length","plan.filter(isClosed).length")
 change(24,"const source=$input.first().json.data||'';",`const catalog=$input.all();
if(catalog.length!==1)throw Error('UNEXPECTED_CATALOG_COUNT');
const source=catalog[0].json.data||'';`)
 // The original five parity bindings (source, release, test, asset and connector)
 // still execute, including private access expiry and negative controls.
 change(29,'const recorded=r?.createdAt;',"const recorded=r?.sourceCreatedAt;\n if(r&&!Number.isFinite(Date.parse(recorded)))issues.push('SOURCE_TIMESTAMP_REQUIRED');")
 change(29,"const kind=privateGate?'authenticated-receipt':'live';","const kind=privateGate?'offline-authenticated-receipt':'offline-local-fixture';")
 change(29,'direct:direct&&!issues.length','offlineReplay:true,direct:false,fixtureDirect:direct&&!issues.length')
 change(29,'liveSource:good(page?.source)','fixtureSource:good(page?.source)')
 const marker='report.parity=parity;'
 const tail=nodes[29].parameters.jsCode.split(marker)[1]
 change(29,marker+tail,`report.parity=parity;
report.offlineReplay=true;
report.publish=false;
report.parityMatched=parity.filter(p=>p.ok).length;
report.liveMatched=0;
report.receiptMatched=parity.filter(p=>p.ok&&p.protected).length;
report.parityScope='إعادة فحص الأدلة على نسخة محلية فقط. لا يثبت هذا الفحص تطابق الخادم المنشور أو اكتمال النشر.';
report.pendingSource=parity.filter(p=>!p.ok).map(p=>p.app);
report.offlineParityPassed=parity.every(p=>p.ok);
report.allReleaseChecks=false;
report.allDirect=false;
return [{json:{...previous,offlineReplay:true,state:report.offlineParityPassed?'offline-replayed':'offline-parity-review',details:JSON.stringify(report)}}];`)
 const tables=new Set()
 for(const [i,n] of nodes.entries()){
  if(n.credentials||n.retryOnFail)throw Error('UNSAFE_NODE_'+i)
  if(n.type.endsWith('.scheduleTrigger'))n.disabled=true
  if(n.type.endsWith('.stickyNote')&&n.parameters.content.includes('09:00'))
   n.parameters.content='## نسخة محلية معزولة\nالجدولة معطلة. تقتصر المطابقة على البيانات المعاد تشغيلها ولا تؤكد أي نشر.'
  if(n.type.endsWith('.dataTable')){
   const label=n.parameters.dataTableId.cachedResultName
   if(!['HRB_Development_Log','HRB_Dev_Runs','HRB_Dev_Proof','HRB_Dev_Docs','HRB_Release_Parity'].includes(label))throw Error('UNKNOWN_TABLE')
   tables.add(label)
   n.parameters.dataTableId={__rl:true,mode:'id',value:'LOCAL_'+label}
  }
  if(n.type.endsWith('.httpRequest')){
   const p=n.parameters
   if(p.options?.redirect?.redirect?.followRedirects!==false || (p.method??'GET')!=='GET')throw Error('UNSAFE_HTTP_'+i)
   p.url='http://127.0.0.1:'+(i===26||i===27?'4280':'4279')+new URL(p.url).pathname
  }
 }
 if(tables.size!==5)throw Error('INCOMPLETE_MAPPING')
 return {name:'HRB | Offline closure and parity review | 30',nodes,connections,active:false,pinData:{},
   settings:{...settings,availableInMCP:false,saveManualExecutions:false,saveDataSuccessExecution:'none',saveDataErrorExecution:'none'}}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const w=upgrade(readFileSync(process.argv[2]))
 writeFileSync(process.argv[3],JSON.stringify(w,null,2)+'\n',{flag:'wx',mode:0o600})
}
