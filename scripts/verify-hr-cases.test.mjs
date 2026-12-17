/** Run with Node 24 and the repository's Zod version. All fixtures stay in memory. */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import {
  caseListSchema, createCaseSchema, hrCaseKinds, hrCasePhases, nextCasePhase, updateCaseSchema,
} from "../shared/hrCase.ts";

const uuid = "c2c73e88-13e7-4396-af17-394fec0d3fa6";
const active = {tenantId:"test-A", user:{id:3,role:"admin",tenantRole:"owner",openId:"tester"}};
const newInput = kind => ({kind, requestId:uuid, title:"Sample", scheduledOn:"2026-12-17",
  employeeNo:kind==="recruitment"?null:"E-1", candidateRef:kind==="recruitment"?"C-1":null});
const finish = kind => ({kind,id:uuid,revision:2,action:"complete",note:"Completed",
  score:kind==="performance"?5:null, minutes:kind==="training"?120:null,
  recommendation:kind==="recruitment"?"shortlist":null});
const start = {kind:"training",id:uuid,revision:1,action:"start",note:null,score:null,minutes:null,recommendation:null};

for(const kind of hrCaseKinds) {
  test(kind+" accepts only its corresponding subject and completion evidence",()=>{
    const input = newInput(kind);
    assert.ok(createCaseSchema.safeParse(input).success);
    assert.ok(!createCaseSchema.safeParse({...input,employeeNo:null,candidateRef:null}).success);
    assert.ok(!createCaseSchema.safeParse({...input,employeeNo:"E-1",candidateRef:"C-1"}).success);
    const done = finish(kind);
    assert.ok(updateCaseSchema.safeParse(done).success);
    assert.ok(!updateCaseSchema.safeParse({...done,note:" "}).success);
    assert.ok(!updateCaseSchema.safeParse({...done,score:null,minutes:null,recommendation:null}).success);
    assert.ok(!updateCaseSchema.safeParse({...done,kind:kind==="training"?"performance":"training"}).success);
    assert.ok(updateCaseSchema.safeParse({...start,kind,action:"cancel",note:"Duplicate"}).success);
  });
  test(kind+" accepts no authority fields from clients",()=>{
    for(const extra of [{tenantId:"test-B"},{phase:"completed"},{actor:2},{role:"admin"}]){
      assert.ok(!caseListSchema.safeParse({kind,page:0,archived:false,...extra}).success);
      assert.ok(!createCaseSchema.safeParse({...newInput(kind),...extra}).success);
      assert.ok(!updateCaseSchema.safeParse({...finish(kind),...extra}).success);
    }
  });
}
test("reject malformed evidence, dates and revisions",()=>{
  for(const score of [0,5.5,-1,6,"4"])assert.ok(!updateCaseSchema.safeParse({...finish("performance"),score}).success);
  for(const minutes of [0,60001,1.5])assert.ok(!updateCaseSchema.safeParse({...finish("training"),minutes}).success);
  assert.ok(!updateCaseSchema.safeParse({...finish("recruitment"),recommendation:"hire"}).success);
  assert.ok(!createCaseSchema.safeParse({...newInput("training"),scheduledOn:"2026-02-29"}).success);
  assert.ok(!updateCaseSchema.safeParse({...start,revision:0}).success);
  assert.ok(!updateCaseSchema.safeParse({...start,action:"cancel"}).success);
});
test("the full transition matrix rejects skips and reopening terminal rows",()=>{
  const transitions = {"open/start":"started","open/cancel":"cancelled","started/cancel":"cancelled","started/complete":"completed"};
  for(const from of hrCasePhases)for(const action of ["start","complete","cancel"]){
    assert.equal(nextCasePhase(from,action),transitions[from+"/"+action]??null);
  }
});

// Exercise the real router handlers. Substitute only the tRPC transport,
// the SQL tag and the database adapter. PostgreSQL itself is NOT executed.
const fake = {
  "@trpc/server":'export class TRPCError extends Error {constructor(o){super(o.message);this.code=o.code}}',
  "drizzle-orm":'export const sql=(parts,...values)=>({text:parts.join("?").replace(/\\s+/g," ").trim(),values});',
  "./_helpers":'export const requireDb=async()=>globalThis.__hrCasesTestDb;',
  "../_core/trpc":`
    export const router = r => r;
    export const admittedEnterpriseProcedure = (scope,permission) => {
      if(scope!=="hr"||permission!=="hr") throw Error("HR gate needed");
      return { use: middleware => ({ input: schema => {
        const call = handler => (ctx,input) => middleware({ctx,next:()=>handler({ctx,input:schema.parse(input)})});
        return {query: call,mutation: call};
      }}) };
    };
  `,
};
const hook=registerHooks({resolve(specifier,context,next){
  if(context.parentURL?.endsWith("/server/routers/hrCases.ts")){
    if(Object.hasOwn(fake,specifier))return {url:"data:text/javascript,"+encodeURIComponent(fake[specifier]),shortCircuit:true};
    if(specifier.startsWith("."))return next(specifier+".ts",context);
  }
  return next(specifier,context);
}});
const {hrCasesRouter:api}=await import("../server/routers/hrCases.ts");
hook.deregister();

function database(...responses){
  const log=[];
  const db = {
    async execute({text,values}){
      log.push({text,values});
      assert.ok(responses.length,"unexpected call "+text);
      const rows = responses.shift();
      if(rows instanceof Error)throw rows;
      return {rows};
    },
    async transaction(cb){return cb(db);},
  };
  globalThis.__hrCasesTestDb=db;
  return log;
}
test("deny a global admin with ordinary membership before storage",async()=>{
  const log=database();
  const user={...active.user,tenantRole:"member"};
  for(const [fn,input] of [[api.create,newInput("training")],[api.list,{kind:"training",archived:false,page:0}],[api.advance,start]])
    await assert.rejects(async()=>fn({...active,user},input),{code:"FORBIDDEN"});
  assert.equal(log.length,0);
});
test("deny revoked authority while waiting on a mutation",async()=>{
  const log=database([]);
  await assert.rejects(api.create(active,newInput("training")),{code:"FORBIDDEN"});
  assert.equal(log.length,1);
  assert.match(log[0].text,/FOR SHARE OF u,m/);
  assert.ok(log[0].values.includes(active.tenantId));
});
test("no employee of another institution can be selected by employee number",async()=>{
  const log=database([{}],[]);
  await assert.rejects(api.create(active,newInput("training")),{code:"NOT_FOUND"});
  assert.match(log[1].text,/tenant_id=\? AND employee_no=\?/);
  assert.deepEqual(log[1].values,["test-A","E-1"]);
  assert.equal(log.length,2);
});
test("fresh record emits one audit event, never compensation",async()=>{
  const log=database([{}],[{id:13}],[{id:uuid}],[]);
  const res=await api.create(active,newInput("performance"));
  assert.equal(res.replayed,false);
  assert.match(log[2].text,/ON CONFLICT DO NOTHING/);
  assert.match(log[3].text,/INSERT INTO audit_trail/);
  assert.equal(log.length,4);
  for(const row of log)assert.doesNotMatch(row.text,/salary|payroll|payment/i);
});
test("exact replay returns existing receipt, conflicting content does not",async()=>{
  const log=database([{}],[],[{id:uuid}]);
  assert.deepEqual(await api.create(active,newInput("recruitment")),{id:uuid,replayed:true});
  assert.equal(log.length,3);
  assert.match(log[2].text,/tenant_id=\? AND request_id=\?::uuid AND created_by=\?/);
  assert.match(log[2].text,/candidate_ref IS NOT DISTINCT FROM/);
  database([{}],[],[]);
  await assert.rejects(api.create(active,newInput("recruitment")),{code:"CONFLICT"});
});
test("stale revision, foreign case and terminal case cannot be changed",async()=>{
  for(const [prior,code] of [[[],"NOT_FOUND"],[[{phase:"open",revision:2}],"CONFLICT"],[[{phase:"cancelled",revision:1}],"CONFLICT"]]){
    const log=database([{}],prior);
    await assert.rejects(api.advance(active,start),{code});
    assert.equal(log.length,2);
    assert.match(log[1].text,/tenant_id=\? AND id=\?::uuid AND kind=\? FOR UPDATE/);
    assert.deepEqual(log[1].values,["test-A",uuid,"training"]);
  }
});
test("completion advances exactly one revision and stores evidence in the same transaction",async()=>{
  const log=database([{}],[{phase:"started",revision:2}],[{revision:3}],[]);
  assert.deepEqual(await api.advance(active,finish("performance")),{id:uuid,phase:"completed",revision:3});
  assert.ok(log[2].values.includes(5));
  assert.deepEqual(log[2].values.slice(-4),["test-A",uuid,"performance",2]);
  assert.match(log[3].text,/INSERT INTO audit_trail/);
  database([{}],[{phase:"started",revision:2}],[{revision:3}],new Error("audit failed"));
  await assert.rejects(api.advance(active,finish("training")),/audit failed/);
});
test("list distinguishes empty, error and paginated results",async()=>{
  const list=()=>api.list(active,{kind:"training",archived:true,page:1});
  let log=database([]);
  assert.deepEqual(await list(),{items:[],more:false});
  assert.match(log[0].text,/e.tenant_id=h.tenant_id/);
  assert.deepEqual(log[0].values,["test-A","training",true,25]);
  database(new Error("offline"));
  await assert.rejects(list(),/offline/);
  database(Array.from({length:26},(_,i)=>({id:i+1})));
  const result=await list(); assert.equal(result.items.length,25); assert.equal(result.more,true);
});
test("all three routes mount the same scoped view and separate empty from error states",()=>{
  const source=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
  const client=source("client/src/pages/hr/HrCases.tsx");
  for(const name of ["Recruitment","Training","Performance"]){
    assert.ok(source("client/src/pages/hr/"+name+".tsx").includes('kind="'+name.toLowerCase()+'"'));
  }
  assert.match(client,/list.isError/);
  assert.match(client,/!rows.length/);
  assert.match(source("server/routers/hr.ts"),/cases: hrCasesRouter/);
  assert.match(source("drizzle/0081_hr_case_files.sql"),/UNIQUE \(tenant_id, request_id\)/);
});
