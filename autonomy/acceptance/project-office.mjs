// Offline projection for the two artifacts independently reproduced byte for byte.
// It has no network access and never mutates the supplied table snapshot.
import {verify} from './verify.mjs'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'
const sha=x=>createHash('sha256').update(x).digest('hex')
const snapshot='b33cdce44b283144dc812e9ba184270e50711e6008b14031737d1bd7bd1d2ebb'
export function isolatedEvents(bytes){
 assert.equal(sha(bytes),snapshot,'UNREVIEWED_INPUT')
 const tables=JSON.parse(bytes)
 const rows=tables.find(t=>t.name==='HRB_Development_Log').rows
 const proofs=tables.find(t=>t.name==='HRB_Dev_Proof').rows
 const gates=verify()
 const projected=[]
 for(const ticket of ['OFFICE-14','OFFICE-01']){
  const chain=gates.chains.find(t=>t.ticket===ticket)
  const {notes,tests,events}=chain
  const [proof]=proofs.filter(p=>p.ticket===ticket)
  const history=rows.filter(r=>r.ticket===ticket).sort((a,b)=>a.id-b.id)
  const test=history.at(-1), version=history.findLast(e=>e.version!==null).version
  assert.equal(test.event,'test_pass')
  assert.equal(test.sha,proof.sha)
  assert.equal(test.checks,tests)
  assert.equal(proof.version,String(version))
  assert.equal(proof.total,''+tests)
  assert.equal(proof.passed,proof.total)
  assert.deepEqual([proof.failed,proof.skipped],['0','0'])
  assert.equal(notes.base_commit,test.sha)
  assert.equal(notes.patch_sha256,null)
  assert.equal(notes.independent_binary_identical,true)
  assert.equal(notes.independent_worker_sha256,proof.artifact)
  assert.deepEqual(events.map(e=>e.event),['test_pass','review_checked','preview_pass','technical_receipt'])
  for(const item of events.slice(1)){
   assert.equal(item.worker_sha256,proof.artifact)
   assert.equal(item.manifest_sha256,gates.manifest_sha256)
   projected.push({ticket,area:proof.area,sha:proof.sha,version,event:item.event,
     proof:'local-'+item.event_sha256,checks:0,priority:null,summary:null,acceptance:null})
  }
 }
 return {scope:'ISOLATED_OFFICE_REPLAY_ONLY',source_sha256:snapshot,manifest_sha256:gates.manifest_sha256,
   cloudWrites:0,productionAuthorized:false,projected}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 console.log(JSON.stringify(isolatedEvents(readFileSync(process.argv[2])),null,2))
}
