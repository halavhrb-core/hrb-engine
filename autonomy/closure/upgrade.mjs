import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export const archiveVersion = 'e41170eb-221d-4593-88d3-8edcd99593a2';
export const expected = 'f9ba2af0aca495a5982d04b56499adce9557014a8287ba127dbdd3f71e000d08';
export const hash = x=>createHash('sha256').update(x).digest('hex');
export function readArchive(path) {
  const read=name=>execFileSync('unzip',['-p',path,name],{maxBuffer:1024*1024});
  const raw=read('workflow.json');
  if(hash(raw)!==expected)throw Error('UNRECOGNIZED_WORKFLOW');
  const data=JSON.parse(read('data.json'));
  if(data.version!==archiveVersion||data.publication?.liveVersionId!==archiveVersion)
    throw Error('UNRECOGNIZED_RELEASE');
  return {raw,proof:data.proof,docs:data.docs};
}

function replaceOnce(s,from,to){
  if(s.split(from).length!==2)throw Error('UNEXPECTED_NODE_BODY');
  return s.replace(from,()=>to);
}
export function upgrade(raw) {
  if(hash(raw)!==expected)throw Error('UNRECOGNIZED_WORKFLOW');
  const w=JSON.parse(raw);
  function replace(index,from,to) {
    const n=w.nodes[index];
    if(n.type!=='n8n-nodes-base.code')throw Error('UNEXPECTED_NODE');
    n.parameters.jsCode=replaceOnce(n.parameters.jsCode,from,to);
  }
  // A receipt in the event history is not itself an accepted test bundle.
  replace(7,"technicalClose:state==='closed'","receiptReady:state==='closed',technicalClose:false");
  replace(7,"Number(a.technicalClose)-Number(b.technicalClose)","Number(a.receiptReady)-Number(b.receiptReady)");
  replace(7,"} else if(e.event==='suggestion')",` } else if(e.version!=null && e.version!==version) {
        blocked=true;continue;
      } else if(e.event==='suggestion')`);
  replace(9,"x.area===t.area&&x.ticket===t.ticket",
    "x.area===t.area&&x.ticket===t.ticket&&x.sha===t.sha&&x.version===String(t.version)");
  replace(9,"const verdict=evaluate(p,t);",`let verdict=evaluate(p,t);
 if(verdict==='local-pass' && t.tests>0 && String(t.tests)!==p.total) verdict='count-mismatch';`);
  replace(9,'return {json:{...t,verdict,match,passed,detail}};',
    `const technicalClose=Boolean(t.receiptReady && t.state==='closed' && t.tests>0 && passed);
 return {json:{...t,verdict,match,passed,detail,technicalClose}};`);
  replace(11,'const checked=t.passed?',`const closed=t.technicalClose===true && t.state==='closed' && t.passed===true &&
   t.verdict==='local-pass' && t.tests>0 && t.detail?.total===String(t.tests);
 const closureState=closed?'closed':t.state==='closed'?'proof-required':t.state;
 const buildState=t.passed?`);
  replace(11,"'verified-local'):t.verdict==='missing'?t.state:'inspect';",
    "'verified-local'):t.verdict==='missing'?'not-tested':'inspect';");
  replace(11,'const follow=t.passed?',`const follow=closed?'تم الإقفال الفني. يبقى اعتماد النشر منفصلاً.':
   closureState==='proof-required'?'أرفق إثبات اختبار مطابقاً للإصدار والبصمة والعدد قبل الإقفال.':t.passed?`);
  replace(11,'JSON.stringify({local:t.verdict','JSON.stringify({closureState,buildState,technicalClose:closed,local:t.verdict');
  replace(11,"'حالة السجل · '+t.status",`'حالة الإقفال · '+(closed?'مغلق فنيًا':closureState==='proof-required'?'الدليل غير مكتمل':t.status)`);
  replace(11,'[checked,document,verify,t.priority]','[closureState,buildState,document,verify,t.priority]');
  replace(11,'state:checked','state:closureState');
  replace(16,`const needs=plan.filter(r=>r.doc.state!=='closed');`,`function isClosed(r) {
 const v=JSON.parse(r.doc.verify);
 return r.doc.state==='closed' && v.closureState==='closed' && v.technicalClose===true &&
  v.log==='closed' && r.passed===true && v.local==='local-pass' &&
  Number.isSafeInteger(v.testsInLog) && v.testsInLog>0 && String(v.testsInLog)===v.total &&
  [v.report,v.build,v.artifact].every(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x));
}
const needs=plan.filter(r=>!isClosed(r));`);
  replace(16,"r=>r.doc.state==='verified-build'","r=>r.passed===true&&JSON.parse(r.doc.verify).buildState==='verified-build'");
  replace(16,"plan.filter(r=>r.doc.state==='closed').length","plan.filter(isClosed).length");
  // Only an inactive, disconnected clone may leave the audit environment.
  w.active=false;
  w.name='HRB | P0-12 | Local technical closure review';
  Object.assign(w.settings,{availableInMCP:false,saveManualExecutions:false,
    saveDataSuccessExecution:'none',saveDataErrorExecution:'none'});
  for (const n of w.nodes) {
    if(n.credentials) throw Error('UNEXPECTED_CREDENTIALS');
    if(n.type.endsWith('.scheduleTrigger')) n.disabled=true;
    if(n.type.endsWith('.dataTable')) {
      const label=n.parameters.dataTableId.cachedResultName;
      n.parameters.dataTableId={__rl:true,mode:'id',value:'LOCAL_'+label};
    }
    if(n.type.endsWith('.httpRequest'))n.parameters.url='http://127.0.0.1:4279'+new URL(n.parameters.url).pathname;
    if(n.type.endsWith('.stickyNote')&&n.parameters.content.includes('09:00'))
      n.parameters.content='## نسخة معزولة غير نشطة\nالموعد معطل. عيّن جداول التطوير المحلية وعنوان المعاينة الداخلية قبل التحقق.';
  }
  return w;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const {raw}=readArchive(process.argv[2]);
  writeFileSync(process.argv[3],JSON.stringify(upgrade(raw),null,2)+'\n',{flag:'wx',mode:0o600});
}
