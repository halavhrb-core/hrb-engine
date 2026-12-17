import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import {DatabaseSync} from "node:sqlite";
import {randomUUID,createHash} from "node:crypto";
import {isTenantAdminRole} from "../server/auth/tenantAdminRole.ts";

// Isolated SQL adapter. The PostgreSQL locking semantics require a separate DB run.
const read = name => readFileSync(new URL(name,import.meta.url),"utf8");
const business=read("../server/routers/businessOnboarding.ts");
const sites=read("../server/routers/siteOperations.ts");
const db=new DatabaseSync(":memory:");
db.exec(`
CREATE TABLE business_prefill_requests(request_id TEXT PRIMARY KEY, tenant_id TEXT, identifier_type TEXT,
identifier_hash TEXT,source_method TEXT,requested_by INT, status TEXT DEFAULT 'PREFILL_PENDING_CONFIRMATION',
created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE business_onboarding_audit_log(tenant_id TEXT,action TEXT,actor_id INT,correlation_id TEXT,
subject_type TEXT,subject_ref TEXT,detail TEXT);
CREATE TABLE tenant_registrations(tenant_id TEXT PRIMARY KEY,legal_name TEXT,commercial_registration_hash TEXT,
verification_status TEXT,evidence TEXT,verified_at TEXT,verified_by TEXT, updated_at TEXT);
CREATE TABLE legal_data_admissions(tenant_id TEXT PRIMARY KEY,status TEXT,evidence TEXT);
CREATE TABLE tenant_setup_progress(tenant_id TEXT,step_code TEXT,state TEXT,summary TEXT,updated_by INT,updated_at TEXT,
UNIQUE(tenant_id,step_code));
CREATE TABLE branches(id INTEGER PRIMARY KEY,tenant_id TEXT,code TEXT,name TEXT,address TEXT,operating_profile TEXT,is_active INT DEFAULT 1);
CREATE UNIQUE INDEX branches_tenant_code_uq ON branches(tenant_id,code) WHERE code IS NOT NULL;
`);
db.function("now",()=>new Date().toISOString());
let failAudit=false;
const sql=(chunks,...args)=>({stmt:chunks.join("?"),args});
const execute=async ({stmt,args})=>{
  if (stmt.includes("pg_advisory_xact_lock")) return {rows:[]};
  if(failAudit && stmt.includes("INSERT INTO business_onboarding_audit_log")) throw Error("AUDIT_FAIL");
  stmt=stmt.replace(/::jsonb/g,"").replace(/FOR (UPDATE|SHARE)/g,"")
    .replace("tenant_registrations.evidence || EXCLUDED.evidence","json_patch(tenant_registrations.evidence, EXCLUDED.evidence)");
  try{return {rows:db.prepare(stmt).all(...args)}}catch(e){
    if(e.message.includes("UNIQUE constraint failed"))e.code="23505";
    throw e;
  }
};
const database={execute,transaction:async callback=>{
  db.exec("BEGIN IMMEDIATE");
  try{const result=await callback({execute});db.exec("COMMIT");return result}
  catch(e){db.exec("ROLLBACK");throw e}
}};
class TRPCError extends Error{constructor({code}){super(code);this.code=code}}
const hooks={sql,randomUUID,createHash,TRPCError,isTenantAdminRole,requireDb:async()=>database,getDb:async()=>database,
  assertCurrentTenantAdmin:async(_,tenant,id)=>{if(id!==1||!["A","B"].includes(tenant))throw Error("FORBIDDEN")}};
const businessHelpers=business.slice(business.indexOf("function hash("),business.indexOf("function shortCode("))+
  business.slice(business.indexOf("function requireTenantAdmin("),business.indexOf("async function ensureDefaultTemplates("));
const siteHelpers=sites.slice(sites.indexOf("async function audit("),sites.indexOf("async function assertCurrentTenantAdmin("))+
  sites.slice(sites.indexOf("function translate("),sites.indexOf("export const siteOperationsRouter"));
const get=(src,name,helpers)=>{
  const start=src.indexOf(".mutation(",src.indexOf("  "+name+":"))+10;
  const handler=src.slice(start,src.indexOf("\n    }),",start)+6);
  const code=stripTypeScriptTypes(helpers+"\nconst handler = "+handler,{mode:"transform"});
  return new Function(...Object.keys(hooks),code+"\nreturn handler;")(...Object.values(hooks));
};
const prefill=get(business,"requestBusinessPrefill",businessHelpers);
const submit=get(business,"submitBusinessIdentity",businessHelpers);
const save=get(sites,"saveSite",siteHelpers);
const session=(input,tenantId="A",id=1)=>({ctx:{tenantId,user:{id,role:"admin",tenantRole:"owner"}},input});
const scan={identifierType:"QR",identifier:"INTERNAL-TEST-LOCAL-ONLY"};
const businessIdentity={legalName:"عينة اختبار",commercialRegistration:"NOT-A-REAL-CR"};
const branch={code:"TEST",name:"فرع اختبار",profile:{type:"branch"}};
const count=action=>db.prepare("SELECT count(*) n FROM business_onboarding_audit_log WHERE action=?").get(action).n;
test("G05/G06 email and Google signup route through same email lock before provisioning (source only)",()=>{
  const p=read("../server/_core/subscriberProvisioning.ts");
  for(const route of ["subscriptionSignupRoutes","googleSignupRoutes"])
    assert.match(read("../server/_core/"+route+".ts"),/await provisionVerifiedSubscriber\(/);
  assert.match(p,/pg_advisory_xact_lock[\s\S]*lower\(email\)[\s\S]*ACCOUNT_ALREADY_EXISTS[\s\S]*INSERT INTO tenants/);
});
test("G06 prefill after a lost response reuses one receipt and one audit",async()=>{
  const first=await prefill(session(scan));
  const next=await prefill(session({...scan}));
  assert.equal(next.requestId,first.requestId);
  assert.equal(next.externalLookupPerformed,false);
  assert.equal(count("BUSINESS_PREFILL_REQUESTED"),1);
  assert.equal(db.prepare("SELECT identifier_hash FROM business_prefill_requests").get().identifier_hash,
    createHash("sha256").update(scan.identifier).digest("hex"));
});
test("G06 tenant, type and terminal status delimit prefill reuse",async()=>{
  const base=await prefill(session(scan));
  const other=await prefill(session(scan,"B"));
  const barcode=await prefill(session({...scan,identifierType:"BARCODE"}));
  assert.equal(new Set([base.requestId,other.requestId,barcode.requestId]).size,3);
  db.prepare("UPDATE business_prefill_requests SET status='EXPIRED' WHERE request_id=?").run(base.requestId);
  assert.notEqual((await prefill(session(scan))).requestId,base.requestId);
});
test("G06 pending identity retry preserves the original audit and never admits data",async()=>{
  const first=await submit(session(businessIdentity));
  const next=await submit(session({...businessIdentity}));
  assert.equal(count("BUSINESS_IDENTITY_SUBMITTED"),1);
  assert.equal(next.reused,true);
  assert.equal(first.realDataAllowed,false);
  assert.equal(db.prepare("SELECT status FROM legal_data_admissions").get().status,"LOCKED");
  db.exec("UPDATE tenant_registrations SET verification_status='VERIFIED'");
  await assert.rejects(submit(session(businessIdentity)),/PRECONDITION_FAILED/);
});
test("G07 branch replay returns its original id without a second audit",async()=>{
  const a=await save(session(branch));
  const again=await save(session({...branch,address:""}));
  assert.equal(a.id,again.id);
  assert.equal(count("SITE_CREATED"),1);
  assert.notEqual((await save(session(branch,"B"))).id,a.id);
});
test("G07 same code with different data or inactive site remains a conflict",async()=>{
  await assert.rejects(save(session({...branch,name:"فرع مختلف"})),/CONFLICT/);
  db.exec("UPDATE branches SET is_active=0 WHERE tenant_id='A'");
  await assert.rejects(save(session(branch)),/CONFLICT/);
});
test("G07 check authority before replay and fail closed for another actor",async()=>{
  await assert.rejects(save(session(branch,"B",2)),/FORBIDDEN/);
  assert.match(sites,/await assertCurrentTenantAdmin\(tx, ctx.tenantId, ctx.user.id\);[\s\S]*INSERT INTO branches/);
});
test("G06 prefill and identity roll back on interrupted audit",async()=>{
  failAudit=true;
  try{
    await assert.rejects(prefill(session({...scan,identifier:"TEST-ROLLBACK"})),/AUDIT_FAIL/);
    await assert.rejects(submit(session(businessIdentity,"B")),/AUDIT_FAIL/);
  }finally{failAudit=false}
  assert.equal(db.prepare("SELECT count(*) n FROM tenant_registrations WHERE tenant_id='B'").get().n,0);
  assert.equal((await prefill(session({...scan,identifier:"TEST-ROLLBACK"}))).reused,false);
});
