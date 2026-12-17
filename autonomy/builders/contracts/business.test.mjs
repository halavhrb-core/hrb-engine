// Run only against a dedicated temporary database, as a non-superuser.
// This injects test identity/context and pg connections. The business router,
// its SQL, input parser, audit chain, Drizzle and tRPC execute unmodified.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {registerHooks} from "node:module";
import {randomUUID,createHash} from "node:crypto";
import {drizzle} from "drizzle-orm/node-postgres";
import {initTRPC,TRPCError} from "@trpc/server";
import pg from "pg";
import {preview} from "./preview.mjs";

const read=path=>readFileSync(new URL("../../../"+path,import.meta.url),"utf8");
const sha=value=>createHash("sha256").update(value).digest("hex");
async function load(db) {
  const routerUrl=new URL("../../../server/routers/aiBusinessServices.ts",import.meta.url).href;
  const auditUrl=new URL("../../../server/auth/auditRecorder.ts",import.meta.url).href;
  const t=initTRPC.create();
  const gate=(_module,required)=>t.procedure.use(({ctx,next})=>{
    if(!Array.isArray(ctx.enterpriseAccess.permissions)||!ctx.enterpriseAccess.permissions.includes(required))
      throw new TRPCError({code:"FORBIDDEN"});
    return next();
  });
  globalThis.testRouterBindings={db,create:t.router,gate};
  const injected=new Map([
    ["../db","export const getDb=async()=>globalThis.testRouterBindings.db"],
    ["../_core/trpc","export const {gate:admittedEnterpriseProcedure,gate:enterpriseProcedure,create:router}=globalThis.testRouterBindings"],
    ["../services/localContentTools","export const proofreadInput=()=>{throw Error('UNUSED')},mediaInput=proofreadInput,proofreadLocal=proofreadInput,prepareMediaLocal=proofreadInput"],
    ["../_core/aiProviderAdapter","export const aiErrorToArabic=()=>{},hrbChatCompletion=()=>{throw Error('MODEL_FORBIDDEN')}"]
  ]);
  const hooks=registerHooks({resolve(name,ctx,next){
    if([routerUrl,auditUrl].includes(ctx.parentURL)) {
      if(injected.has(name))return {shortCircuit:true,url:"data:text/javascript,"+encodeURIComponent(injected.get(name))};
      if(name.startsWith("."))return next(name+".ts",ctx);
    }
    return next(name,ctx);
  }});
  try { return (await import(routerUrl)).aiBusinessServicesRouter; }
  finally {hooks.deregister()}
}
test("04 real runLocal, PostgreSQL migration, duplicate guard, audit chain, scoped retrieval and HTML draft",async t=>{
  assert.equal(process.env.HRB_BUILDER_TEST_DB,"hrb_builders_test");
  const pool=new pg.Pool({database:"hrb_builders_test",max:1});
  const schema="lab_"+randomUUID().replaceAll("-","");
  const {rows:[info]}=await pool.query("SELECT current_database() name,rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user");
  let created=false;
  t.after(async()=>{
    try { if(created)await pool.query('ROLLBACK; DROP SCHEMA '+schema+' CASCADE'); }
    finally {await pool.end();delete globalThis.testRouterBindings}
  });
  assert.deepEqual(info,{name:"hrb_builders_test",rolsuper:false,rolbypassrls:false});
  await pool.query("CREATE SCHEMA "+schema+"; SET search_path TO "+schema);
  created=true;
  await pool.query("CREATE TABLE users(id integer primary key); INSERT INTO users VALUES(91),(92)");
  const createAudit=read("drizzle/0003_phase3_tables.sql").match(/CREATE TABLE IF NOT EXISTS "audit_trail" \([\s\S]*?\n\);/)[0];
  await pool.query(createAudit);
  await pool.query(read("drizzle/0017_tenant_settings_audit_chain.sql").match(/ALTER TABLE audit_trail[\s\S]*?;/)[0]);
  await pool.query(read("drizzle/0060_ai_business_service_actions.sql"));
  const router=await load(drizzle(pool));
  const ctx={tenantId:"lab-a",user:{id:91},enterpriseAccess:{permissions:["ai_services","ai_services_prepare"]}};
  const a=router.createCaller(ctx),b=router.createCaller({...ctx,tenantId:"lab-b",user:{id:92}});
  const input={serviceId:"article-content",objective:"تجربة محلية",idempotencyKey:"local-test-001",
    facts:{brand_context:"تقرير المحاصيل",objective:"مطابقة تكلفة الدورة"}};
  const viewer=router.createCaller({...ctx,enterpriseAccess:{permissions:["ai_services"]}});
  await assert.rejects(viewer.runLocal(input),e=>e.code==="FORBIDDEN");
  const result=await a.runLocal(input);
  assert.equal(result.deduplicated,false);
  assert.equal(result.mode,"PREPARE");
  assert.equal(result.status,"PREPARED_INTERNAL");
  assert.equal(result.result.dispatched,false);
  const replay=await a.runLocal(input);
  assert.equal(replay.deduplicated,true);
  assert.equal(replay.actionId,result.actionId);
  await assert.rejects(a.runLocal({...input,objective:"مختلف"}),e=>e.code==="CONFLICT");
  const row=await a.detail({actionId:result.actionId});
  assert.deepEqual(row.result_snapshot,result.result);
  assert.equal((await a.recent()).actions.length,1);
  assert.equal((await b.recent()).actions.length,0);
  await assert.rejects(b.detail({actionId:result.actionId}),e=>e.code==="NOT_FOUND");
  const {rows}=await pool.query("SELECT * FROM audit_trail ORDER BY id");
  assert.equal(rows.length,1);
  const audit=rows[0];
  assert.equal(audit.tenant_id,"lab-a");
  assert.equal(audit.entity_id,result.actionId);
  assert.equal(audit.new_value.localOnly,true);
  assert.equal(audit.new_value.externalCostHalalas,0);
  assert.equal(audit.new_value.resultDigest,sha(JSON.stringify(result.result)));
  assert.equal(audit.hash_chain,sha(JSON.stringify({prevHash:"0".repeat(64),action:"ai_business_service_action",entityType:"ai_business_service",entityId:result.actionId,userId:"91"})));
  const page=preview(row);
  assert.ok(page.includes("تقرير المحاصيل")&&page.includes("مطابقة تكلفة الدورة"));
  assert.equal(page.includes("<script"),false);
  assert.throws(()=>preview({...row,status:"FAILED"}));
  if(process.env.HRB_TEST_DRAFT_FILE)writeFileSync(process.env.HRB_TEST_DRAFT_FILE,page,{flag:"wx",mode:0o600});
  t.diagnostic(JSON.stringify({service:input.serviceId,action_id:result.actionId,result_sha256:audit.new_value.resultDigest,
    preview_sha256:sha(page),audit_chain:audit.hash_chain,own:1,foreign:0,dispatch:false}));
});
