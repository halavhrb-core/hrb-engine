import { readFileSync } from 'node:fs'
import { check, scope, sha, text } from './primitives.mjs'
import * as commerce from './commerce.mjs'
import * as field from './field.mjs'
import * as operations from './operations.mjs'
import { createFixture } from './fixtures.mjs'

const immutable=v=>{
  if(v && typeof v==='object') {
    Object.values(v).forEach(immutable)
    Object.freeze(v)
  }
  return v
}
export const knowledge=immutable(JSON.parse(readFileSync(new URL('knowledge.json',import.meta.url),'utf8')))
const handlers=Object.freeze({...commerce,...field,...operations})
const ids=Object.keys(knowledge)
check(ids.length===29 && ids.every(id=>typeof handlers[knowledge[id].operation]==='function'),'INCOMPLETE_REGISTRY')
export function fixture(id,index=0) {
  check(Object.hasOwn(knowledge,id) && Number.isSafeInteger(index) && index>=0 && index<29,'INVALID_SLOT')
  return createFixture(knowledge[id].operation,index,ids.filter(a=>a!=='coordinator'))
}
export const samples=immutable(Object.fromEntries(ids.map(id=>[id,fixture(id)])))

// Trusted caller resolves tenant membership. Inputs and evidence are detached
// snapshots. The returned draft is not an authorization to post or dispatch.
export function execute(agentId,input,context={}) {
  check(Object.hasOwn(knowledge,agentId),'UNKNOWN_AGENT')
  check(input && typeof input==='object' && !Array.isArray(input),'INVALID_REQUEST')
  const tenantId=text(input.tenantId)
  check(!['default','1','*'].includes(tenantId) && (context.tenantId===tenantId ||
    (context.tenantId===undefined && input.synthetic===true && tenantId==='lab-a')),'TENANT_MISMATCH')
  scope(input,tenantId)
  if(agentId==='coordinator') check(Array.isArray(input.specialists) &&
    input.specialists.every(id=>Object.hasOwn(knowledge,id)&&id!=='coordinator'),'UNREGISTERED_AGENT')
  const profile=knowledge[agentId]
  const result=handlers[profile.operation](structuredClone(input))
  scope(result,tenantId)
  return {agent_id:agentId,tenantId,operation:profile.operation,result,
    input_sha256:sha(input),output_sha256:sha(result),knowledge_sha256:sha(profile),
    scope:'LOCAL_COMPUTATION',synthetic:input.synthetic===true,external_calls:0}
}
