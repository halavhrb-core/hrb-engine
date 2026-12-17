import {registerHooks,syncBuiltinESMExports} from "node:module";
import {readFileSync} from "node:fs";
import http,{createServer} from "node:http";
import {once} from "node:events";
import {test} from "node:test";
import assert from "node:assert/strict";
import {model,parseLocal,localTransport} from "./local-inference.mjs";

const moduleName = new URL("../../server/_core/aiProviderAdapter.ts",import.meta.url);
const stubs=new Map([
  ["drizzle-orm","export function sql(parts,...args){return {parts,args}}"],
  ["../db","export async function getDb(){if(globalThis.offlineDb)return null;return {async execute(q){globalThis.usageRows.push(q);return {rows:[]}}}}"],
  ["./errorHandler","export const generateCorrelationId=()=> 'test-trace'"],
  ["./aiPricing","export const calculateAiCost=()=>({costSar:0,billingUnit:'reported',billableQuantity:0,costSource:'reported'})"],
  ["./secretCrypto","export function decryptSecret(){throw Error('credential lookup denied')}"],
  ["./privacyGate","export function assertExternalTextAllowed(){throw Error('external request denied')}"]
]);
const hooks=registerHooks({resolve(name,context,next){
  if (context.parentURL===moduleName.href && stubs.has(name))
    return {shortCircuit:true,url:"data:text/javascript,"+encodeURIComponent(stubs.get(name))};
  return next(name,context);
}});
const api=await import(moduleName.href);
hooks.deregister();
const messages=[{role:"system",content:"Only cite inventory #44."},{role:"user",content:"Quantity?"}];
const answer={
  model,choices:[{index:0,message:{role:"assistant",content:"3 [#44]"},finish_reason:"stop"}],
  usage:{prompt_tokens:10,completion_tokens:3,total_tokens:13},
};

test("Local model schema rejects cost, truncated output, unknown model and duplicate knowledge",()=>{
  assert.equal(parseLocal(answer,"hash").provider_reported_cost_sar,0);
  for(const patch of [{model:"unknown"},{cost_sar:1},{provider_reported_cost_sar:1},{usage:{...answer.usage,cost:1}},{choices:[]},{usage:{}},
    {choices:[{...answer.choices[0],finish_reason:"length"}]},
    {choices:[{...answer.choices[0],message:{role:"assistant",content:'{"knowledge":["A"," a "]}'}}]}])
    assert.throws(()=>parseLocal({...answer,...patch},"hash"));
  assert.throws(()=>localTransport([]));
  assert.throws(()=>localTransport(messages,-1));
});
test("Adapter uses one loopback-only attempt, never follows redirects or falls back on failure",async t=>{
  const received=[];
  let redirects=false, external=0;
  const listener=createServer(async(req,res)=>{
    const parts=[];
    for await (const chunk of req) parts.push(chunk);
    received.push({url:req.url,body:JSON.parse(Buffer.concat(parts)),auth:req.headers.authorization});
    if(redirects){res.writeHead(302,{Location:"https://example.invalid"});res.end();return}
    res.writeHead(200,{"Content-Type":"application/json"});
    res.end(JSON.stringify(answer));
  });
  // If the real model is running this test must never connect to it.
  listener.listen(0,"127.0.0.1");
  await once(listener,"listening");
  t.after(()=>listener.close());
  const original=http.request;
  const mocked=t.mock.method(http,"request",(target,options,callback)=>{
    assert.equal(target,"http://127.0.0.1:18121/v1/chat/completions");
    const url=new URL(target);
    url.port=listener.address().port;
    return original(url,options,callback);
  });
  syncBuiltinESMExports();
  t.after(()=>{mocked.mock.restore();syncBuiltinESMExports()});
  t.mock.method(globalThis,"fetch",async()=>{external++;throw Error("External fetch denied")});
  globalThis.usageRows=[];
  const saved={...process.env};
  t.after(()=>{delete globalThis.usageRows;delete globalThis.offlineDb;process.env=saved});
  process.env.HRB_AI_EXTERNAL_PROCESSING_ENABLED="false";
  process.env.HRB_N8N_AI_ROUTER_URL="https://example.invalid";
  process.env.HRB_AI_LEGACY_ENV_FALLBACK="true";
  const job={messages,agent_id:"local-builder",tenant_id:"test-a",max_tokens:2000};
  await assert.rejects(api.hrbChatCompletion({...job,tenant_id:""}),/LOCAL_TENANT_REQUIRED/);
  const result=await api.hrbChatCompletion(job);
  assert.equal(result.choices[0].message.content,"3 [#44]");
  assert.equal(result._hrb.provider_used,model);
  assert.equal(result._hrb.attempts,1);
  assert.equal(result.provider_reported_cost_sar,0);
  assert.equal(api.getProviderState(model),"ACTIVE");
  assert.deepEqual(received[0].body.messages,messages);
  assert.equal(received[0].body.model,model);
  assert.equal(received[0].body.max_tokens,1024);
  assert.equal(received[0].body.tenant_id,undefined);
  assert.equal(received[0].auth,undefined);
  assert.equal(received[0].url,"/v1/chat/completions");
  process.env.HRB_AI_EXTERNAL_PROCESSING_ENABLED="true";
  redirects=true;
  for(const routing of [{agent_id:"coordinator"},{local_only:true},{workflow_id:"daily"},{request_kind:"autonomy.daily"}])
    await assert.rejects(api.hrbChatCompletion({messages,tenant_id:"test-b",...routing,external_processing_approved:true}),/LOCAL_INFERENCE_UNAVAILABLE/);
  assert.equal(api.getProviderState(model),"DEGRADED");
  assert.equal(external,0);
  assert.equal(received.length,5);
  redirects=false;
  globalThis.offlineDb=true;
  await assert.rejects(api.hrbChatCompletion(job),/LOCAL_AUDIT_UNAVAILABLE/);
  assert.equal(received.length,6);
  assert.equal(external,0);
  assert.equal(globalThis.usageRows.length,5);
  for(const [i,q] of globalThis.usageRows.entries()){
    assert.match(q.parts.join(" "),/INSERT INTO ai_usage_log/);
    assert.equal(q.args[0],i===0?"test-a":"test-b");
    assert.ok(q.args.includes(i===0?"success":"failed"));
  }
});
test("Service routes keep the role, source digest, tenant and approval checks",()=>{
  const route=readFileSync(new URL("../../server/routers/aiBusinessServices.ts",import.meta.url),"utf8");
  assert.match(route,/assertModePermission\(mode, ctx.enterpriseAccess.permissions\)/);
  assert.match(route,/local_only: true/);
  assert.match(route,/external_processing_approved: false/);
  assert.match(route,/externalCostHalalas:0, sourceDigest:digest/);
  assert.match(route,/requested_by = \$\{userId\} AND request_snapshot->>'digest'/);
  assert.match(route,/approval_required = true/);
});
