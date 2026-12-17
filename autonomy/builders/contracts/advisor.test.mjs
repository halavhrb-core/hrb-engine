import {test} from "node:test";
import assert from "node:assert/strict";
import {randomBytes,createHash} from "node:crypto";
import {once} from "node:events";
import http from "node:http";
import {syncBuiltinESMExports} from "node:module";
import {createAdvisor,validateAnswer} from "./advisor.mjs";

const sha=text=>createHash("sha256").update(text).digest("hex");
const secret=randomBytes(32).toString("hex"),token="Bearer "+secret;
const text="تستلم البوابة شحنتين.",question="كم شحنة تستلم البوابة؟";
const doc={id:"ref7",tenant:"lab-a",verified:true,purpose:"advisor",revoked:false,text,question,
  version:"12",sha256:sha(text),validFrom:"2026-01-01T00:00:00Z",expires:"2099-01-01T00:00:00Z"};
const member={user:"member",tenant:doc.tenant,grants:["advisor:read"],document:doc};
const input={mode:"extract",tenant:"lab-a",source:doc.id,question,request_id:"request-1"};
function context(principal=member) {
  const rows=[];
  return {rows,authorize:async credential=>credential===secret?principal:null,audit:async event=>{rows.push(event)}};
}
test("01 n8n loopback POST, authorized local source answer, timed success and failure without tools",async t=>{
 const ctx=context(),api=createAdvisor(ctx),server=api.server();
 server.listen(0,"127.0.0.1");await once(server,"listening");
 t.after(()=>server.close());
 const post=(data,authorization=token)=>fetch("http://127.0.0.1:"+server.address().port+"/v1/advisor",{
   method:"POST",headers:{authorization},body:JSON.stringify(data)
 });
 const success=await post(input),value=await success.json();
 assert.equal(success.status,200);
 assert.equal(value.answer,text);
 assert.equal(value.source,doc.id);
 assert.equal(value.sha256,doc.sha256);
 assert.equal(value.receipt,ctx.rows[0].receipt);
 assert.equal(value.request_id,input.request_id);
 assert.equal((await post({...input,tools:["forbidden"]})).status,400);
 assert.equal((await post({...input,tenant:"lab-b"})).status,403);
 assert.equal((await post(input,"Bearer "+"9".repeat(32))).status,403);
 assert.equal((await post({...input,question:"another"})).status,403);
 assert.equal(ctx.rows.length,5);
 for(const {receipt,...event} of ctx.rows){
   assert.equal(receipt,sha(JSON.stringify(event)));
   assert.ok(event.elapsed_ms>=0);
   assert.equal(event.external_cost_sar,0);
   assert.ok(!JSON.stringify(event).includes(text));
 }
 assert.deepEqual(ctx.rows.map(r=>r.error),[null,"BAD_REQUEST","DENIED","DENIED","SOURCE_DENIED"]);
});
test("02 context, provenance, schema, tenant and source integrity",async()=>{
 assert.deepEqual(validateAnswer(JSON.stringify({answer:text,source:doc.id}),doc),{answer:text,source:doc.id});
 for(const raw of ["{}",'{"answer":"not in source","source":"ref7"}',JSON.stringify({answer:text,source:"ref9"}),
   JSON.stringify({answer:text,source:"ref7",tool_calls:[]})]) assert.throws(()=>validateAnswer(raw,doc));
 for(const patch of [{tenant:"lab-b"},{verified:false},{text:""},{text:"changed"},{revoked:true},{version:null},{purpose:"public"}]){
   const api=createAdvisor(context({...member,document:{...doc,...patch}}));
   await assert.rejects(api.ask(token,input),/SOURCE_DENIED/);
 }
 const denied=createAdvisor(context({...member,grants:"advisor:read"}));
 await assert.rejects(denied.ask(token,input),/DENIED/);
 let n=0;
 const revoked=createAdvisor({...context(),authorize:async()=>++n===1?member:null});
 await assert.rejects(revoked.ask(token,input),/DENIED/);
});
test("03 cold readiness requires a fresh source, audit and actual local connection in model mode",async t=>{
 const ctx=context(),api=createAdvisor(ctx);
 const ready=await api.startup(token,input);
 assert.equal(ready.ready,true);
 assert.equal(ready.proof.answer,text);
 assert.equal(ready.proof.mode,"extract");
 const stale=createAdvisor(context({...member,document:{...doc,expires:"2026-01-01T00:00:00Z"}}));
 assert.deepEqual(await stale.startup(token,input),{ready:false,error:"SOURCE_STALE"});
 const broken=createAdvisor({...ctx,audit:async()=>{throw Error("unavailable")}});
 assert.deepEqual(await broken.startup(token,input),{ready:false,error:"AUDIT_UNAVAILABLE"});
 const attempted=[];
 const mock=t.mock.method(http,"request",target=>{attempted.push(target);throw Error("model unreachable")});
 syncBuiltinESMExports();
 t.after(()=>{mock.mock.restore();syncBuiltinESMExports()});
 assert.deepEqual(await api.startup(token,{...input,mode:"qwen"}),{ready:false,error:"MODEL_UNAVAILABLE"});
 assert.deepEqual(attempted,["http://127.0.0.1:18121/v1/chat/completions"]);
 assert.equal(ctx.rows.at(-1).error,"MODEL_UNAVAILABLE");
});
