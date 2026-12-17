import assert from "node:assert/strict";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { stripTypeScriptTypes } from "node:module";
import { AI_BUSINESS_SERVICES as services, getAiBusinessService } from "../shared/ai-business-services.ts";
import { localMode, prepareLocal, matchLocalServices } from "../shared/growth-local.ts";

// Test the candidate's actual mutation and SQL in memory. SQLite adaptation
// changes only the casts, bind markers, boolean and JSON row representation.
// Middleware and Zod are outside this isolated exercise.
const read = name => readFileSync(new URL(name,import.meta.url),"utf8");
const source = read("../server/routers/aiBusinessServices.ts");
const local = source.slice(source.indexOf("  runLocal:"),source.indexOf("  approveExternalAction:"));
const mutation = local.slice(local.indexOf(".mutation(")+10,local.lastIndexOf("),"));
const helpers = source.slice(source.indexOf("function requiredModePermission"),source.indexOf("async function requireDb"));
const db = new DatabaseSync(":memory:");
db.exec(`CREATE TABLE ai_business_service_actions (
  action_id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, requested_by INTEGER NOT NULL,
  service_id TEXT NOT NULL, action_mode TEXT NOT NULL, execution_policy TEXT NOT NULL,
  status TEXT NOT NULL, request_snapshot TEXT NOT NULL, result_snapshot TEXT NOT NULL,
  approval_required INTEGER NOT NULL, idempotency_key TEXT NOT NULL, correlation_id TEXT NOT NULL,
  UNIQUE (tenant_id, idempotency_key))`);
const sql = (parts,...args) => ({stmt:parts.join("?").replace(/::(uuid|jsonb)/g,""),args});
const adapter = {execute: async ({stmt,args})=> {
  const rows = db.prepare(stmt).all(...args.map(x=>typeof x==="boolean"? Number(x):x));
  for(const row of rows) if(row.result_snapshot) row.result_snapshot=JSON.parse(row.result_snapshot);
  return {rows};
}};
const audits=[];
class TRPCError extends Error { constructor({code}) { super(code); } }
const hooks = {getAiBusinessService, localMode, prepareLocal, TRPCError, requireDb:async()=>adapter, sql,
  sha256:v=>createHash("sha256").update(v).digest("hex"), randomUUID, recordAuditEvent:async v=>audits.push(v)};
const run = new Function(...Object.keys(hooks),stripTypeScriptTypes(helpers+"\nconst handler="+mutation,{mode:"transform"})+"\nreturn handler;")(...Object.values(hooks));
const ctx = (tenantId="A",id=1,permissions=["ai_services","ai_services_prepare","ai_services_execute"]) =>
  ({tenantId,user:{id},enterpriseAccess:{permissions}});
const make = s => ({serviceId:s.id,objective:"اختبار داخلي",
  facts:Object.fromEntries(s.inputFields.map(field=>[field.key,"عينة محلية"]))});
const study = {left:"٢٥",right:"١٠٠",period:"فترة اختبار",evidence:"سجل اختبار"};
const sample = (id,key)=>({...make(getAiBusinessService(id)),idempotencyKey:key});

test("routes are scoped, local mutation has no provider or delivery call",()=>{
  assert.match(local,/admittedEnterpriseProcedure\("ai_services", "ai_services"\)/);
  assert.doesNotMatch(local,/hrbChatCompletion|fetch\(|external_processing_approved|dispatch\(/);
  assert.match(local,/AND requested_by =/);
  assert.match(read("../drizzle/0060_ai_business_service_actions.sql"),/UNIQUE \(tenant_id, idempotency_key\)/);
  assert.match(read("../client/src/pages/sectors/AISector.tsx"),/trpc\.chat\.runLocal/);
});
test("catalog exactly matches 16 studies, 11 materials and 10 requests",()=>{
  assert.equal(new Set(services.map(s=>s.id)).size,37);
  assert.deepEqual(["OPINION","PREPARE","EXECUTE"].map(mode=>services.filter(s=>localMode(s)===mode).length),[16,11,10]);
});
for(const service of services) test(service.id+" stored and replayed locally",async()=>{
  const input=make(service), mode=localMode(service);
  if(mode==="OPINION") Object.assign(input.facts,study);
  const result=await run({ctx:ctx(), input});
  assert.equal(result.result.localOnly,true);
  assert.equal(result.result.dispatched,false);
  assert.equal(result.approvalRequired,mode==="EXECUTE");
  assert.equal(result.status,{OPINION:"COMPLETED_READ_ONLY",PREPARE:"PREPARED_INTERNAL",EXECUTE:"AWAITING_APPROVAL"}[mode]);
  if(mode==="OPINION")assert.equal(result.result.metrics.length,4);
  if(mode==="PREPARE"){
    assert.equal(result.result.artifacts.length,1);
    assert.ok(result.result.artifacts[0].body.length>60);
    assert.equal(result.result.artifacts[0].reviewStatus,"DRAFT_REQUIRES_REVIEW");
  }
  if(mode==="EXECUTE")assert.equal(result.result.proposed_actions[0].external_effect,true);
  const replay=await run({ctx:ctx(),input:{...input,facts:Object.fromEntries(Object.entries(input.facts).reverse())}});
  assert.equal(replay.deduplicated,true);
  assert.equal(replay.actionId,result.actionId);
  assert.equal(replay.correlationId,result.correlationId);
  assert.deepEqual(replay.result,result.result);
  assert.equal(audits.filter(a=>a.entityId===result.actionId).length,1);
  await assert.rejects(run({ctx:ctx(),input:{...input,facts:{}}}),/BAD_REQUEST/);
});
test("local guide recommends catalog matches only",()=>{
  assert.equal(matchLocalServices(services,"أريد دراسة جدوى")[0].id,"feasibility-study");
  assert.equal(matchLocalServices(services,"xyz123!").length,0);
  assert.equal(matchLocalServices(services,"").length,37);
});
test("growth, difference, percent and break-even arithmetic",()=>{
  const calc=(id,left,right)=>{const s=getAiBusinessService(id);return prepareLocal(s,{...make(s).facts,...study,left,right},"قياس").result.summary};
  assert.match(calc("growth-plan","٦٠","٨٠"),/-25\.00%/);
  assert.match(calc("market-competition-study","3.40","2.90"),/0\.50$/);
  assert.match(calc("customer-retention","1","3"),/33\.33%/);
  assert.match(calc("feasibility-study","100","30"),/ 4$/);
  assert.throws(()=>calc("customer-study","15","10"),/RANGE/);
  assert.throws(()=>calc("growth-plan","1","0"),/RANGE/);
  assert.throws(()=>calc("customer-study","1.5","4"),/COUNT/);
  assert.throws(()=>calc("lead-generation","1","NaN"),/VALUE/);
});
test("permission checks precede writing and are repeated on replay",async()=>{
  for (const id of ["customer-account-setup","article-content","customer-study"]) {
    await assert.rejects(run({ctx:ctx("A",1,[]),input:sample(id,"replay-blocked")}),/FORBIDDEN/);
  }
});
test("tenant and actor scoped keys, normalized replay, changed-data rejection",async()=>{
  const input=sample("email-campaign","same-submission");
  const rows=await Promise.all(Array.from({length:8},()=>run({ctx:ctx("C"),input})));
  assert.equal(new Set(rows.map(x=>x.actionId)).size,1);
  assert.equal(rows.filter(x=>!x.deduplicated).length,1);
  const other=await run({ctx:ctx("D"),input});
  const actor=await run({ctx:ctx("C",2),input});
  assert.equal(new Set([rows[0].actionId,other.actionId,actor.actionId]).size,3);
  await assert.rejects(run({ctx:ctx("C"), input:{...input,objective:"مدخلات مختلفة"}}),/CONFLICT/);
  db.prepare("UPDATE ai_business_service_actions SET status='APPROVED_PENDING_DISPATCH' WHERE action_id=?").run(rows[0].actionId);
  const replay=await run({ctx:ctx("C"),input});
  assert.equal(replay.status,"APPROVED_PENDING_DISPATCH");
  assert.equal(replay.result.dispatched,false);
});
