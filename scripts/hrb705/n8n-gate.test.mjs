import test from 'node:test'
import assert from 'node:assert/strict'
import {validate} from './n8n-gate.mjs'
import {knowledge, fixture} from '../../autonomy/sectors/index.mjs'
import {sha} from '../../autonomy/sectors/primitives.mjs'

const ids=Object.keys(knowledge)
const make=(input,overrides={})=>{
  const payload=JSON.stringify(input)
  return ids.map(agent=>({agent,reviewer:'fixture',revoked:false,synthetic:false,
                   payload,digest:sha(payload),...overrides}))
}
const samples=Array.from({length:29},(_,i)=>fixture(ids[0],i))

test('no approvals or 28 approvals cannot start',()=>{
  for(const n of [0,28])assert.throws(()=>validate(make(samples).slice(0,n),'lab-a'),/MISSING_APPROVED_INPUT/)
})
test('approved flags cannot rehabilitate synthetic or cross-tenant inputs',()=>{
  for(const t of ['lab-a','lab-b'])assert.throws(()=>validate(make(samples),t),/SOURCE_MISMATCH/)
})
test('payload duplication is rejected',()=>{
  assert.throws(()=>validate(make(Array(29).fill(samples[0])),'lab-a'),/SLOTS/)
})
test('revocation, digest drift and missing reviewer block the daily trigger',()=>{
  for(const changes of [{revoked:true},{digest:'x'},{reviewer:''},{synthetic:true}]){
    assert.throws(()=>validate(make(samples,changes),'lab-a'),/UNVERIFIED_SOURCE/)
  }
})
import {requiredDays} from './n8n-gate.mjs'
import {build} from '../../autonomy/run.mjs'
test('Riyadh immediate slot plus next scheduled slot, without charging a replay',()=>{
  const slot={current_day:'2026-12-17',day:'2026-12-18'}
  const quota={used:0,current_build:null,future:false}
  assert.deepEqual(requiredDays(slot,quota),[slot.current_day,slot.day])
  assert.deepEqual(requiredDays({...slot,day:slot.current_day},quota),[slot.current_day])
  assert.deepEqual(requiredDays(slot,{...quota,used:99}),[slot.current_day])
  assert.deepEqual(requiredDays(slot,{...quota,used:100,current_build:build}),[slot.current_day])
  assert.throws(()=>requiredDays(slot,{...quota,used:100}),/DAILY_CAP/)
  assert.throws(()=>requiredDays(slot,{...quota,current_build:'other'}),/DAILY_BUILD/)
  assert.throws(()=>requiredDays(slot,{...quota,future:true}),/DAILY_BUILD/)
})
