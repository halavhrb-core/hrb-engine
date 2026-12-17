import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {verify} from './verify.mjs'

const proof=JSON.parse(readFileSync(new URL('../../docs/operations/evidence/autonomy/local-acceptance.json',import.meta.url)))
test('all receipts bind one pinned manifest and retain task-specific source hashes',()=>{
 const result=verify(proof)
 assert.equal(result.chains.length,10)
 assert.equal(new Set(result.chains.map(c=>c.ticket)).size,10)
 assert.equal(result.current_site_tests,140)
 assert.equal(result.historical_site_tests,25)
 assert.equal(result.sector_suite_tests,37)
 for(const c of result.chains){
   assert.ok(c.events.every(e=>e.manifest_sha256===result.manifest_sha256))
   assert.deepEqual(c.events.map(x=>x.event),['test_pass','review_checked','preview_pass','technical_receipt'])
   assert.equal(new Set(c.events.map(e=>e.source_sha256)).size,1)
 }
 assert.deepEqual(result.pending,['CI-76'])
 assert.equal(result.n8n_live_updates,0)
 assert.equal(result.production_approvals,0)
})
const changes={
 'changed suite hash':p=>p.manifest_sha256='f'.repeat(64),
 'changed source at review':p=>p.chains[0].events[1].source_sha256='0'.repeat(64),
 'missing test evidence':p=>p.chains[0].events.shift(),
 'different preview identity':p=>p.chains[1].events[2]=p.chains[0].events[2],
 'different finance artifact':p=>{const f=p.chains.find(x=>x.ticket==='FIN-01');f.events[2].worker_sha256=f.notes.independent_worker_sha256},
 'review after preview':p=>p.chains[0].events[1].timestamp=p.issued_at,
 'expired chronology':p=>p.issued_at='2000-01-01T00:00:00Z',
 'unverified CI closure':p=>p.pending=[],
 'fake publish approval':p=>p.production_approvals=1,
 'fake live update':p=>p.n8n_live_updates=1,
 'duplicate receipt':p=>p.chains.push(p.chains[0]),
 'different farm scope':p=>p.chains.find(x=>x.ticket==='E2E-23').notes.physical_device=true,
 'invalid review approval count':p=>p.chains[0].tests++,
}
for(const [title,change] of Object.entries(changes))test('refuse '+title,()=>{
 const altered=structuredClone(proof)
 change(altered)
 assert.throws(()=>verify(altered))
})
