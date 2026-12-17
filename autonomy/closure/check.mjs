import {strict as assert} from 'node:assert';
import {runInNewContext} from 'node:vm';
import {readFileSync} from 'node:fs';
import {hash,readArchive,archiveVersion,upgrade} from './upgrade.mjs';

const {raw,proof,docs}=readArchive(process.argv[2]), previous=JSON.parse(raw), patched=upgrade(raw);
const file=readFileSync(process.argv[3]);
assert.deepEqual(patched,JSON.parse(file));
const cases=[];
function test(label,f){f();cases.push(label)}
test('exact archive pin and inactive copy',()=>{
  assert.throws(()=>upgrade(Buffer.concat([raw,Buffer.from(' ')])),/UNRECOGNIZED/);
  assert.equal(patched.active,false);
  assert.equal(patched.nodes.length,25);
  assert.deepEqual(patched.connections,previous.connections);
  assert.equal(patched.nodes.filter(n=>n.type.endsWith('.scheduleTrigger')&&!n.disabled).length,0);
  assert.ok(!/https:|@|credentials|chatgpt\.site|n8n\.cloud/.test(file.toString()));
  assert.ok(patched.nodes.filter(n=>n.parameters.dataTableId).every(n=>n.parameters.dataTableId.value.startsWith('LOCAL_')));
});
const events=['open','test_pass','review_checked','preview_pass','technical_receipt'].map((event,i)=>({
  id:i+1,event,ticket:proof.ticket,area:proof.area,priority:1,version:Number(proof.version),sha:proof.sha,
  proof:'receipt-'+i,summary:'Archived offline evidence',acceptance:'Verify source-bound task',checks:i===1?Number(proof.total):0
}));
function cycle({w=patched,log=events,proofs=[proof],live=proof.build,old=[],tamper=false}={}) {
  const cache={};
  const items=rows=>rows.map(json=>({json}));
  const wrap=rows=>({all:()=>rows,first:()=>rows[0]});
  function save(index,rows){cache[w.nodes[index].name]=rows;return rows}
  function node(index,input){
    const code=w.nodes[index].parameters.jsCode;
    const result=runInNewContext('(function(){'+code+'\n})()',{
      $input:wrap(items(input)), $execution:{id:'local-review'},
      $:name=>wrap(cache[name])
    },{timeout:500,contextCodeGeneration:{strings:false,wasm:false}});
    return save(index,result);
  }
  save(3,items([{state:'started'}]));
  save(5,items([{build:live}]));
  save(24,items([{ok:true}]));
  node(7,log);node(9,proofs);
  const plan=node(11,old)[0].json.list;
  const persisted=JSON.parse(JSON.stringify(plan.map(r=>r.doc)));
  if(tamper)persisted[0].state='changed';
  const result=node(16,persisted)[0].json;
  const report=JSON.parse(result.details);
  assert.equal(report.publish,false);
  assert.equal(Number(result.pending)+report.technicalClose,plan.length);
  return {plan,report,doc:plan[0].doc,verify:JSON.parse(plan[0].doc.verify)};
}
const before=cycle({w:previous}),beforeAbsent=cycle({w:previous,proofs:[]}),after=cycle();
test('original positive path loses closure',()=>assert.equal(before.report.technicalClose,0));
test('original absent proof falsely closes',()=>assert.equal(beforeAbsent.report.technicalClose,1));
test('receipt plus matching proof retains both states',()=>{
  assert.equal(after.doc.state,'closed');assert.equal(after.report.technicalClose,1);
  assert.equal(after.verify.closureState,'closed');assert.equal(after.verify.buildState,'verified-build');assert.equal(after.report.matched,1);
});
test('missing proof refuses closure',()=>{const r=cycle({proofs:[]});assert.equal(r.report.technicalClose,0);assert.equal(r.doc.state,'proof-required')});
test('confirmed test alone cannot close',()=>{const r=cycle({log:events.slice(0,2)});assert.equal(r.report.technicalClose,0);assert.equal(r.report.matched,1)});
for(const [k,v] of Object.entries({report:'',build:'',artifact:'',sha:'f'.repeat(40),area:'platform',ticket:'AA-1',version:'2',failed:'1',skipped:'1',passed:'0',checks:'{}'}))
  test('reject invalid '+k,()=>assert.equal(cycle({proofs:[{...proof,[k]:v}]}).report.technicalClose,0));
test('independent build status when deployment differs',()=>{const r=cycle({live:'e'.repeat(64)});assert.equal(r.report.matched,0);assert.equal(r.verify.buildState,'different-build');assert.equal(r.report.technicalClose,1)});
test('log count mismatch',()=>assert.equal(cycle({log:events.map((e,i)=>i===1?{...e,checks:11}:e)}).report.technicalClose,0));
test('other revision cannot shadow active proof',()=>assert.equal(cycle({proofs:[proof,{...proof,id:999,sha:'f'.repeat(40)}]}).report.technicalClose,1));
test('failure breaks close chain',()=>assert.equal(cycle({log:[...events,{...events[4],event:'reopen',proof:'reopen-6',id:6}]}).report.technicalClose,0));
test('mismatched receipt version',()=>assert.equal(cycle({log:events.map((e,i)=>i===4?{...e,version:1}:e)}).report.technicalClose,0));
test('same input does not rewrite',()=>assert.equal(cycle({old:[after.doc]}).plan[0].changed,false));
test('tampered readback is blocked',()=>assert.throws(()=>cycle({tamper:true})));
test('archived eleven do not acquire a technical receipt',()=>{
  const rows=docs.map((d,i)=>({id:i+1,event:'open',area:d.area,ticket:d.ticket,version:Number(d.document.match(/الإصدار · (\d+)/)[1]),sha:d.sha,priority:Number(d.priority),proof:'entry-'+i,summary:'Archive',acceptance:'No synthesized closure'}));
  const replay=cycle({log:rows,old:docs});assert.equal(replay.report.technicalClose,0);assert.equal(replay.report.checked,11);
});
console.log(JSON.stringify({status:'PASS',sourceVersion:archiveVersion,sourceSha256:hash(raw),copySha256:hash(file),
  testScope:'archived code nodes 7, 9, 11, 16 with real OFFICE-14 proof and synthetic state transitions; isolated readback',
  before:{matchingProof:before.report.technicalClose,missingProof:beforeAbsent.report.technicalClose},
  after:{matchingProof:after.report.technicalClose,missingProof:cycle({proofs:[]}).report.technicalClose},
  count:cases.length,cases,liveChanges:0,active:false},null,2));
