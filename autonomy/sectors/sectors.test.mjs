import test from 'node:test'
import assert from 'node:assert/strict'
import {knowledge, execute, fixture, samples} from './index.mjs'
import {sha} from './primitives.mjs'

const expected={
  'platform-maintenance':r=>r.action==='HEALTHY' && r.productionChange===false,
  accounting:r=>r.cash===79500 && r.receivable===500 && r.cashPlusReceivables===80000 && !r.posted,
  'saudi-compliance':r=>r.catalogue.services===40 && r.catalogue.rules===9 && r.resident.items.length===6 &&
    r.quote.totalHalalas===1100 && !r.quote.governmentVerified && !r.submitted,
  logistics:r=>r.pieces===1 && r.receiver==='receiver',
  'logistics-dispatch':r=>r.selected.cost===350 && r.options[1].delay===5,
  'fleet-readiness':r=>r.ready,
  'spare-parts':r=>r.available===18 && r.documents.length===2,
  'spare-parts-stock-integrity':r=>r.adjustment===-1 && r.variance==='SHORTAGE',
  'spare-parts-procurement':r=>r.preferred.total===125 && r.offers.length===3,
  'grocery-freshness':r=>r.available===0 && r.reorder===40 && r.lots[1].status==='QUARANTINE',
  manufacturing:r=>r.cost===125 && r.materials[0].remaining===98 && r.finishedQty===11,
  'manufacturing-batch-integrity':r=>r.available===2 && r.quarantined===2,
  'manufacturing-distribution':r=>r.gross===300 && r.outstanding===40 && r.onHand===4,
  agriculture:r=>r.cost===660 && r.unitCost===6.6 && r.trace.length===5,
  'agriculture-cycle-readiness':r=>r.ageDays===77 && r.status==='IN_WINDOW',
  'agriculture-irrigation-readiness':r=>r.overlaps.length===1 && r.energy===10 && r.water===1,
  integrations:r=>r.accepted.length===1 && !r.retry.length && r.duplicates.length===1,
  'market-research':r=>r.median===130 && r.saving===20,
  'customer-onboarding':r=>r.inventory.length===1 && r.inventory[0].stock===1,
  'tenant-context':r=>r.lines[0]==='مخزون الصنف 1',
  homepage:r=>r[0].value===100 && r[0].records.length===1,
  cameras:r=>r.clipId==='clip-1' && r.frameTime===96 && !r.liveStreamVerified,
  'smart-capture':r=>r.estimatedProgress===0.75 && r.review && !r.certified && r.coverage===1,
  inventory:r=>r.from===34 && r.to===3,
  'preventive-maintenance':r=>r.mae===1.5 && r.workOrder.state==='OPEN',
  hr:r=>r.payable===221000 && r.journal[0].credit.withheld===1000,
  'ai-automation':r=>r.messages.length===2 && r.messages[1].content==='نتيجة محلية 1',
  'quality-review':r=>r.decision==='ELIGIBLE_FOR_REVIEW' && !r.approved,
  coordinator:r=>r.schedule.length===28 && !r.dispatched && r.approvalRequired
}
for (const [id,verify] of Object.entries(expected)) {
  test(id+' deterministic result, caller isolation and 29 distinct workloads',()=>{
    const input=samples[id], primary=execute(id,input)
    assert.ok(verify(primary.result))
    assert.equal(primary.output_sha256,sha(primary.result))
    assert.equal(primary.knowledge_sha256,sha(knowledge[id]))
    assert.ok(knowledge[id].sources.length && knowledge[id].rules.length)
    assert.throws(()=>execute(id,input,{tenantId:'lab-b'}),/TENANT_MISMATCH/)
    assert.throws(()=>execute(id,{...input,nested:[{tenant_id:'lab-b'}]}),/TENANT_MISMATCH/)
    const ops=Array.from({length:29},(_,i)=>execute(id,fixture(id,i),{tenantId:'lab-a'}))
    assert.deepEqual(ops[0],primary)
    assert.ok(ops.every(r=>r.external_calls===0 && r.synthetic===true))
    assert.equal(new Set(ops.map(r=>r.input_sha256)).size,29)
    assert.equal(new Set(ops.map(r=>r.output_sha256)).size,29)
  })
}
const mutated=(id,change)=>{
  const input=fixture(id)
  change(input)
  return execute(id,input).result
}

test('E2E-23 links field to cycle, costs, measured harvest and movement without tenant leakage',()=>{
  const r=execute('agriculture',samples.agriculture).result
  assert.deepEqual(r.trace,['field','cycle','water','seed','lab-1'])
  assert.deepEqual(r.movement,{document:'lab-1',quantity:100})
  for (const change of [x=>x.field.tenantId='lab-b',x=>x.inputs[0].cycleId='other',
    x=>x.inputs.push({...x.inputs[0]}),x=>x.cycle.fieldId='other',x=>x.harvest.source='VISUAL_ESTIMATE',
    x=>x.harvest.gross=111,x=>x.harvest.date='2025-01-01',x=>x.harvest.tenantId='lab-b']) {
    assert.throws(()=>mutated('agriculture',change))
  }
})
test('FARMS-01 reverse, empty and touching intervals',()=>{
  const id='agriculture-irrigation-readiness'
  assert.deepEqual(mutated(id,x=>x.periods.reverse()),execute(id,samples[id]).result)
  assert.deepEqual(mutated(id,x=>x.periods=[]).overlaps,[])
  assert.deepEqual(mutated(id,x=>x.periods[1].start=120).overlaps,[])
})
test('debt preserves cash and advance changes cash',()=>{
  const r=mutated('accounting',x=>x.entries[2].kind='debt')
  assert.equal(r.cash,82000)
  assert.equal(r.receivable,500)
  assert.throws(()=>mutated('accounting',x=>x.entries.push(x.entries[0])),/DUPLICATE/)
  assert.throws(()=>mutated('accounting',x=>x.entries[0].currency='USD'),/INVALID_ENTRY/)
})
test('expired offers, incompatible currency, duplicate stock and payroll conflict',()=>{
  assert.throws(()=>mutated('market-research',x=>x.offers[1].expires='2020-01-01'))
  assert.throws(()=>mutated('spare-parts-procurement',x=>x.offers[0].currency='USD'))
  assert.throws(()=>mutated('spare-parts',x=>x.moves[1].qty=100))
  const r=execute('inventory',samples.inventory).result
  assert.equal(mutated('inventory',x=>x.history=[{id:x.id,hash:r.hash}]).applied,false)
  assert.throws(()=>mutated('inventory',x=>x.history=[{id:x.id,hash:'x'}]),/CONFLICT/)
  const payroll=execute('hr',samples.hr).result
  assert.throws(()=>mutated('hr',x=>x.previous=[payroll.journal[0].id]),/DUPLICATE_PAYROLL/)
})
test('refuse unverified or empty tenant material, forged acknowledgements and self-review',()=>{
  for (const change of [x=>x.record.content='',x=>x.record.content='tampered',x=>x.record.classification='PUBLIC',
    x=>x.record.tenantId='lab-b',x=>x.membership.read=[],x=>x.record.validUntil='2026-12-16']) {
    assert.throws(()=>mutated('tenant-context',change))
  }
  assert.throws(()=>mutated('integrations',x=>x.events[1].ack.sha256='bad'))
  assert.throws(()=>mutated('ai-automation',x=>x.receipt.final=false))
  assert.throws(()=>mutated('quality-review',x=>x.reviewer=x.author),/SELF_REVIEW/)
  assert.equal(mutated('quality-review',x=>x.skipped=1).decision,'REJECT')
})
test('registered construction image, observed coverage and contract binding',()=>{
  assert.throws(()=>mutated('smart-capture',x=>x.photo.pixels[0]=0),/INVALID_RASTER/)
  assert.throws(()=>mutated('smart-capture',x=>x.certificate.contract='other'))
  assert.throws(()=>mutated('smart-capture',x=>x.bim.elements[1].x=1))
  assert.throws(()=>mutated('smart-capture',x=>x.reference=x.baseline))
})
test('project dependencies cannot cycle or double book shared resources',()=>{
  assert.throws(()=>mutated('coordinator',x=>x.tasks[0].requires=['task-4']),/DEPENDENCY_CYCLE/)
  const {schedule}=execute('coordinator',samples.coordinator).result
  for (const s of schedule) {
    const t=samples.coordinator.tasks.find(t=>t.id===s.id)
    for(const req of t.requires) assert.ok(schedule.find(item=>item.id===req).end<=s.start)
    assert.ok(schedule.every(b=>b.id===s.id||b.resource!==s.resource||b.end<=s.start||b.start>=s.end))
  }
})

test('require arrays for grants, membership scopes and payroll keys',()=>{
  assert.throws(()=>mutated('tenant-context',x=>x.membership.read='private-other'))
  assert.throws(()=>mutated('integrations',x=>x.grants='sync:read|sync:record'))
  assert.throws(()=>mutated('customer-onboarding',x=>x.membership.permissions='inventory.listing'))
  assert.throws(()=>mutated('customer-onboarding',x=>x.package.activities='retail-private'))
  assert.throws(()=>mutated('customer-onboarding',x=>x.package.permissions='inventory.listing'))
  assert.throws(()=>mutated('hr',x=>x.previous=''))
})
