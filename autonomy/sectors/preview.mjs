// Ephemeral loopback preview for E2E-23, accepts no caller-supplied records.
import { createServer } from 'node:http'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { execute, fixture } from './index.mjs'
import { sha } from './primitives.mjs'
const manifest=Object.fromEntries(['commerce.mjs','field.mjs','fixtures.mjs','index.mjs','knowledge.json','operations.mjs','primitives.mjs','sectors.test.mjs','preview.mjs','../../shared/office-services.mjs','../../shared/office-readiness.mjs','../../shared/resident-investment-readiness.mjs'].sort().map(p=>[p,sha(readFileSync(new URL(p,import.meta.url),'utf8'))]))
const server=createServer((req,res)=>{
  if(req.method!=='GET'||!['/journey','/foreign'].includes(req.url)) return res.writeHead(404).end()
  const input=fixture('agriculture')
  try {
    const result=execute('agriculture',input,{tenantId:req.url==='/journey'?'lab-a':'lab-b'})
    res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(result))
  } catch(e) {
    res.writeHead(e.message==='TENANT_MISMATCH'?403:500).end()
  }
})
server.listen(0,'127.0.0.1')
await once(server,'listening')
try {
  const origin='http://127.0.0.1:'+server.address().port
  const journey=await fetch(origin+'/journey'),foreign=await fetch(origin+'/foreign')
  const payload=await journey.json()
  assert.equal(journey.status,200)
  assert.equal(foreign.status,403)
  assert.equal(await foreign.text(),'')
  assert.equal(payload.result.cost,660)
  assert.equal(payload.result.quantity,100)
  assert.deepEqual(payload.result.trace,['field','cycle','water','seed','lab-1'])
  assert.equal(payload.output_sha256,sha(payload.result))
  console.log(JSON.stringify({ticket:'E2E-23',timestamp:new Date().toISOString(),source_sha256:sha(manifest),
    manifest,localPreview:{own:journey.status,foreign:foreign.status},payload},null,2))
} finally { server.close() }
