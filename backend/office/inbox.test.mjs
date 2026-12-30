import assert from "node:assert/strict";
import {test} from "node:test";
import {readFile} from "node:fs/promises";
import {createOfficeInbox} from "./inbox.mjs";

const origin = "https://office.hrb.it.com";
const url = origin+"/api/office/inbox";
const id = "00000000-0000-4000-8000-000000000001";
const order = {action:"send",id,service:"trade-name",prep:"101",consent:true};
const owner = {verified:true,scope:"office",tenantId:"a",userId:"alpha",permissions:["office.inbox.self"]};
const agent = {...owner,userId:"bravo",permissions:["office.inbox.manage"]};
const make = (data,path="",headers={},base=url) => new Request(base+path,data
  ? {method:"POST",body:JSON.stringify(data),headers:{origin,"x-office-action":"inbox","content-type":"application/json",...headers}}
  : {headers});
const setup = (actor,pool) => createOfficeInbox({appScope:"office",resolveSession:async()=>actor,pool});
test("Office requires a scoped session, exact origin and action, and explicit customer consent before SQL", async () => {
  let count = 0;
  const pool = {connect:()=>{count++;throw new Error("SQL unavailable")}};
  for (const appScope of ["business","",undefined]) assert.throws(()=>createOfficeInbox({appScope,resolveSession:async()=>owner,pool}));
  for (const [actor,status] of [[null,401],[{...owner,verified:"true"},401],[{...owner,scope:"business"},403],[{...owner,tenantId:""},403],[agent,403]]) {
    assert.equal((await setup(actor,pool)(make(order))).status,status);
  }
  const serve = setup(owner,pool);
  for (const [req,status] of [
    [make(order,"",{},"https://hrb.it.com/api/office/inbox"),404],
    [make(order,"",{origin:"https://hrb.it.com"}),403],
    [make(order,"",{"sec-fetch-site":"cross-site"}),403],
    [make(order,"",{"x-office-action":""}),403],
    [make({...order,consent:false}),422],[make({...order,service:"unknown"}),422],
    [make({...order,tenantId:"b"}),422],[make({...order,note:"private"}),422],
    [make({...order,prep:"123"}),422],[make({...order,service:"x".repeat(3000)}),413],
    [make(order,"?mode=manage"),403],[make(undefined,"?mode=mine&mode=manage"),400],
    [make(undefined,"?customer_id=beta"),400],[make(undefined,"?offset=-1"),400]
  ]) assert.equal((await serve(req)).status,status);
  assert.equal(count,0);
  assert.equal((await serve(make(order))).status,503);
});

test("PostgreSQL enforces idempotency, tenant and role isolation, audit and atomic transitions",async t=>{
  let PGlite;
  try { ({PGlite}=await import("@electric-sql/pglite")); }
  catch(e) { if(e.code==="ERR_MODULE_NOT_FOUND")return t.skip("Install @electric-sql/pglite 0.6.4 in the isolated test workspace"); throw e; }
  const db = new PGlite();
  t.after(()=>db.close());
  const migration=await readFile(new URL("./inbox.sql",import.meta.url),"utf8");
  await db.exec(migration);
  await db.exec(migration);
  await db.exec(`CREATE ROLE office_test;
    GRANT USAGE ON SCHEMA hrb_office TO office_test;
    GRANT SELECT,INSERT,UPDATE(state,revision,modified_at) ON hrb_office.inbox TO office_test;
    GRANT INSERT ON hrb_office.history TO office_test;
    SET ROLE office_test;`);
  const pool = {connect:async()=>({query:db.query.bind(db),release(){}})};
  async function send(actor,data,path="",status=200){
    const reply=await setup(actor,pool)(make(data,path));
    assert.equal(reply.status,status,JSON.stringify([actor.userId,data?.action,path]));
    assert.match(reply.headers.get("Cache-Control"),/no-store/);
    const body = await reply.json();
    assert.ok(!JSON.stringify(body).includes("customer_id"));
    return body;
  }
  const manage="?mode=manage";
  const action=(name,revision)=>({id,action:name,revision});
  const saved = await send(owner,order,"",201);
  assert.equal(saved.state,"sent");
  assert.deepEqual(await send(owner,order),saved);
  await send(owner,{...order,prep:"000"},"",409);
  await send(agent,order,manage,403);
  assert.equal((await send(owner)).rows.length,1);
  assert.equal((await send({...owner,userId:"other"})).rows.length,0);
  assert.equal((await send({...agent,tenantId:"b"},undefined,manage)).rows.length,0);
  assert.equal((await send(agent,undefined,manage)).rows.length,1);
  await send({...agent,tenantId:"b"},action("reviewing",1),manage,404);
  await send({...owner,userId:"other"},action("cancelled",1),"",404);
  await send({...agent,userId:owner.userId},action("reviewing",1),manage,403);
  await send(owner,action("reviewing",1),"",409);
  assert.equal((await send(agent,action("reviewing",1),manage)).revision,2);
  await send(owner,action("cancelled",1),"",409);
  await send(agent,action("instructions",2),manage);
  await send(owner,action("closed",3));
  await send(agent,action("reviewing",4),manage,409);
  assert.equal((await send(owner,order)).state,"closed");
  assert.equal((await db.query("SELECT * FROM hrb_office.inbox")).rows.length,0);
  await db.exec("RESET ROLE");
  const history = await db.query("SELECT state FROM hrb_office.history ORDER BY revision");
  assert.deepEqual(history.rows.map(r=>r.state),["sent","reviewing","instructions","closed"]);
  await db.exec("REVOKE INSERT ON hrb_office.history FROM office_test; SET ROLE office_test;");
  await send(owner,{...order,id:"00000000-0000-4000-8000-000000000002"},"",503);
  assert.equal((await send(owner)).rows.length,1,"rollback when history insert fails");
});
