import assert from 'node:assert/strict'
import {randomBytes,createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {loadLocalCapability} from '../../server/services/developmentServices.ts'
import {model} from './local-inference.mjs'
import {Socket} from 'node:net'
const original=Socket.prototype.connect
const signals=[]
Socket.prototype.connect=function(...args){
  const o=Array.isArray(args[0])?args[0][0]:args[0]
  if(o?.host!=='127.0.0.1'||+o.port!==18121)throw Error('ONLY_LOOPBACK_MODEL')
  signals.push(o.port)
  return original.apply(this,args)
}
const digest=s=>createHash('sha256').update(s).digest('hex')
const files=['local-inference.mjs','contracts/advisor.mjs','../capabilities.mjs','../../server/services/developmentServices.ts']
const artifacts=Object.fromEntries(files.map(f=>[f,digest(readFileSync(new URL(f,import.meta.url)))]))
const token=randomBytes(32).toString('hex')
const events=[], observations=[]
const tenant='lab-a'
const document={id:'ref7',tenant,verified:true,purpose:'advisor',revoked:false,
  text:'Gate 4',question:'Which gate is listed?',version:'1',sha256:digest('Gate 4'),
  validFrom:'2026-01-01T00:00:00Z',expires:'2099-01-01T00:00:00Z'}
for(const id of ['capability-03','capability-01','capability-02']){
 const run=await loadLocalCapability(id)
 const host={tenantId:tenant,actorId:'reader',permissions:[id],bearer:'Bearer '+token,
  authorize:async(k,source)=>k===token&&source===document.id?{tenant,user:'reader',grants:['advisor:read'],document}:null,
  audit:async({receipt,...event})=>{assert.equal(receipt,digest(JSON.stringify(event)));events.push({receipt,...event})}}
 const input={request_id:'lab-'+id,mode:'qwen',source:document.id,question:document.question}
 const value=await run(host,input)
 if(id==='capability-03')assert.equal(value.ready,true,JSON.stringify(value))
 const answer=value.proof??value
 assert.equal(answer.request_id,input.request_id)
 assert.equal(answer.answer,document.text)
 assert.equal(answer.source,document.id)
 assert.equal(answer.mode,'qwen')
 assert.equal(answer.sha256,document.sha256)
 assert.equal(answer.receipt,events.at(-1).receipt)
 assert.equal(answer.external_cost_sar,0)
 observations.push({id,request_id:input.request_id,source:document.id,answer_sha256:digest(answer.answer),receipt:answer.receipt})
 const reject=run({...host,tenantId:'lab-b'},{...input,request_id:input.request_id+'-foreign'})
 if(id==='capability-03')assert.deepEqual(await reject,{ready:false,error:'DENIED'})
 else await assert.rejects(reject,/DENIED/)
 assert.equal(events.at(-1).result_sha256,null)
 assert.equal(events.at(-1).error,'DENIED')
}
assert.equal(events.length,6)
assert.equal(signals.length,3)
assert.equal(new Set(events.map(e=>e.receipt)).size,6)
console.log(JSON.stringify({scope:'isolated real model with local test records and in-memory audit verifier',model,
 artifacts,verified:observations,events,model_connections:signals.length,foreign_denials:3,failed:0,skipped:0,external_cost_sar:0},null,2))
