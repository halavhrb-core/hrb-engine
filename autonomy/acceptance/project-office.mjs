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
 const suite=JSON.parse(readFileSync(new URL('./suite.json',import.meta.url)))
 const projected=[],links=[]
 for(const ticket of ['OFFICE-14','OFFICE-01']){
  const chain=gates.chains.find(t=>t.ticket===ticket)
  const {notes,tests,events}=chain
  const matches=proofs.filter(p=>p.ticket===ticket)
  assert.equal(matches.length,1)
  const [proof]=matches
  const site=suite.reports['sites/summary'].data.sites[ticket==='OFFICE-14'?'office14':'office']
  const history=rows.filter(r=>r.ticket===ticket).sort((a,b)=>a.id-b.id)
  const test=history.at(-1), version=history.findLast(e=>e.version!==null).version
  assert.equal(test.event,'test_pass')
  assert.equal(test.proof,'tap-'+proof.report)
  assert.equal(proof.build,site.release?.build??site.build)
  assert.equal(proof.artifact,site.worker_sha256)
  const tap=suite.tests[ticket].author.tap
  assert.equal(sha(tap),events[0].proof_sha256)
  const names=[...tap.matchAll(/^ok (\d+) - (.+)$/gm)].map(m=>m[2])
  assert.deepEqual(names,JSON.parse(proof.checks).names)
  assert.equal(names.length,tests)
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
  // The two TAP digests differ even though the ordered test names match.
  // Bind both report digests and the matching worker, build and ordered test names.
  const link={ticket,sha:proof.sha,version,build:proof.build,artifact:proof.artifact,
    archived_report:proof.report,reproduced_report:sha(tap),ordered_tests:sha(JSON.stringify(names)),
    tests,identical_report_bytes:proof.report===sha(tap),manifest:gates.manifest_sha256}
  let previous=sha(JSON.stringify(link))
  const refs=[]
  for(const item of events.slice(1)){
   assert.equal(item.worker_sha256,proof.artifact)
   assert.equal(item.manifest_sha256,gates.manifest_sha256)
   previous=sha(JSON.stringify([previous,item.event,item.event_sha256]))
   refs.push('local-'+previous)
   projected.push({ticket,area:proof.area,sha:proof.sha,version,event:item.event,
     proof:refs.at(-1),checks:0,priority:null,summary:null,acceptance:null})
  }
  const binding=sha(JSON.stringify([proof.ticket,proof.area,proof.sha,proof.version,proof.report,proof.artifact,
   proof.build,proof.checks,proof.scope,proof.suite,proof.reference,proof.total,proof.passed,proof.failed,
   proof.skipped,test.proof,refs]))
  links.push({...link,binding})
 }
 return {scope:'ISOLATED_OFFICE_REPLAY_ONLY',source_sha256:snapshot,manifest_sha256:gates.manifest_sha256,
   cloudWrites:0,productionAuthorized:false,links,projected}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 console.log(JSON.stringify(isolatedEvents(readFileSync(process.argv[2])),null,2))
}
