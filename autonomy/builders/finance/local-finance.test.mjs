import { test } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import {readFileSync} from "node:fs";
import {randomUUID} from "node:crypto";
import {openRegister,projectCash} from "./local-finance.mjs";

const actor={tenant:"A",user:"clerk",grants:["prepare","read","forecast"]};
const reviewer={tenant:"A",user:"auditor",grants:["approve","read"]};
const scope={tenant:"A",currency:"SAR"};
const foreign={...reviewer,tenant:"B"};
const source="test:synthetic";
const scenario={...scope,id:"cash",revision:2,target:"2026-05",window:2,budget:130,adjustment:10,opening:400,
 history:[140,160,170,190].map((v,i)=>({...scope,id:"line"+i,month:"2026-0"+(i+1),source:"archive/"+i,received:v,paid:50}))};
async function register(t) {
  if(process.env.HRB_BUILDER_TEST_DB!=="hrb_builders_test") throw Error("DEDICATED_TEST_DB_REQUIRED");
  const createPool=()=>new pg.Pool({database:process.env.HRB_BUILDER_TEST_DB,max:12});
  let pool=createPool();
  t.after(async()=>{await pool.end()});
  const {rows:[info]}=await pool.query("SELECT current_database() name,rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user");
  assert.deepEqual(info,{name:"hrb_builders_test",rolsuper:false,rolbypassrls:false});
  await pool.query(readFileSync(new URL("./install.sql",import.meta.url),"utf8"));
  const tenant=randomUUID();
  const translate=ctx=>ctx.tenant==="A"?tenant:"B";
  function open() {
    const db=openRegister(pool);
    return {
      submit:(ctx,x)=>db.submit({...ctx,tenant:translate(ctx)},JSON.parse(JSON.stringify(x,(k,v)=>k==="tenant"&&v==="A"?tenant:v))),
      read:(ctx,...args)=>db.read({...ctx,tenant:translate(ctx)},...args),
      approve:(ctx,...args)=>db.approve({...ctx,tenant:translate(ctx)},...args)
    };
  }
  return {db:open(),pool,tenant,async reopen(){await pool.end();pool=createPool();return open()}};
}
test("16 rolling 2 month backtest, reproducible source and revision with budget variance",()=>{
 const out=projectCash(actor,scenario);
 assert.equal(out.closing,540);
 assert.equal(out.projected,140);
 assert.equal(out.variance,10);
 assert.deepEqual(out.backtest,{errors:[20,25],meanAbsoluteError:22.5});
 assert.deepEqual(out.source,["archive/0","archive/1","archive/2","archive/3"]);
 assert.equal(out.revision,2);
 const revision=projectCash(actor,{...scenario,revision:3,adjustment:-15});
 assert.equal(out.history_sha256,revision.history_sha256);
 assert.notEqual(out.scenario_sha256,revision.scenario_sha256);
 assert.equal(revision.variance,-15);
});
test("16 missing months, unauthorized actor, mixed currencies and duplicate lines rejected",()=>{
 for(const patch of [{tenant:"B"},{currency:"USD"},{source:""},{month:"2026-12"},{id:"line1"},{paid:-1}]) {
   const copy=structuredClone(scenario);Object.assign(copy.history[0],patch);
   assert.throws(()=>projectCash(actor,copy));
 }
 assert.throws(()=>projectCash(reviewer,scenario),/DENIED/);
 assert.throws(()=>projectCash({...actor,grants:"forecast"},scenario),/DENIED/);
});
const line=(id,reference,amount)=>({...scope,id,reference,amount});
const statement={...scope,kind:"match",id:"bank1",source,
 bank:[line("b1","invoice1",400),line("b2","fee",-15),line("b3","x",200),line("b4","x",200)],
 book:[line("j1","invoice1",400),line("j2","fee",-10),line("j3","x",200)]};
test("17 approval only for exact unique pairs, survives reopen, reversible once",async t=>{
 const storage=await register(t);
 let db=storage.db;
 const draft=await db.submit(actor,statement);
 assert.deepEqual(draft.result,{matched:[{bank:"b1",book:"j1"}],bankOnly:["b2"],bookOnly:["j2"],
    ambiguous:[{bank:["b3","b4"],book:["j3"]}],difference:195});
 await assert.rejects(()=>db.approve({...reviewer,user:"clerk"},statement.id,draft.digest),/INDEPENDENT/);
 await assert.rejects(()=>db.approve(foreign,statement.id,draft.digest),/INDEPENDENT/);
 await assert.rejects(()=>db.approve(reviewer,statement.id,"wrong"),/INDEPENDENT/);
 assert.equal(await db.read(foreign,statement.id),null);
 const posted=await db.approve(reviewer,statement.id,draft.digest);
 assert.equal(posted.status,"APPROVED");
 db=await storage.reopen();
 assert.deepEqual(await db.read(actor,statement.id),posted);
 assert.deepEqual(await db.approve(reviewer,statement.id,draft.digest),posted);
 const duplicate=await db.submit(actor,{...statement,id:"bank2"});
 await assert.rejects(()=>db.approve(reviewer,"bank2",duplicate.digest),/ALREADY_MATCHED/);
 const rev={...scope,kind:"reverse",source,target:"bank1",id:"rev1"};
 const first=await db.submit(actor,rev), second=await db.submit(actor,{...rev,id:"rev2"});
 assert.equal((await db.approve(reviewer,rev.id,first.digest)).result.reversed,"bank1");
 await assert.rejects(()=>db.approve(reviewer,"rev2",second.digest),/ALREADY_REVERSED/);
 assert.equal((await db.read(reviewer,"bank1")).status,"REVERSED");
 assert.equal((await db.approve(reviewer,"bank2",duplicate.digest)).status,"APPROVED");
});
test("17 source, scope, idempotency and precision enforced",async t=>{
 const {db}=await register(t);
 for(const patch of [{tenant:"B"},{amount:0.1},{currency:"USD"}]) {
   const copy=structuredClone(statement);Object.assign(copy.bank[0],patch);
   await assert.rejects(()=>db.submit(actor,copy));
 }
 await assert.rejects(()=>db.submit(actor,{...statement,source:""}));
 const first=await db.submit(actor,statement);
 assert.deepEqual(first,await db.submit(actor,statement));
 await assert.rejects(()=>db.submit(actor,{...statement,source:"changed"}),/CONFLICT/);
});
const addition={...scope,id:"asset1",kind:"add",asset:"tractor",month:"2026-01",source,cost:10000,salvage:900,life:3};
test("25 asset register, straight-line minor units, disposal entry and approval replay",async t=>{
 const {db}=await register(t);
 const post=async(record,value)=>{
   const draft=await db.submit(actor,record), posted=await db.approve(reviewer,record.id,draft.digest);
   assert.equal(posted.result.value,value);
   assert.equal(posted.status,"APPROVED");
   assert.equal(posted.result.posting.reduce((sum,row)=>sum+row.debit-row.credit,0),0);
   assert.deepEqual(await db.approve(reviewer,record.id,draft.digest),posted);
   assert.equal((await db.submit(actor,record)).receipt_sha256,posted.receipt_sha256);
   return posted;
 };
 await post(addition,10000);
 const depr={...scope,id:"d2",kind:"depreciate",asset:"tractor",month:"2026-02",source};
 await post(depr,6967);
 await post({...depr,id:"d3",month:"2026-03"},3934);
 const d4=await post({...depr,id:"d4",month:"2026-04"},900);
 assert.equal(d4.result.accumulated,9100);
 await assert.rejects(()=>db.submit(actor,{...depr,id:"d5",month:"2026-05"}),/INTERVAL/);
 const sale=await post({...depr,kind:"dispose",id:"sale",month:"2026-05",proceeds:1000},0);
 assert.equal(sale.result.disposed,true);
 assert.equal(sale.sequence,5);
 assert.equal(sale.result.posting.find(x=>x.account==="loss_or_gain").credit,100);
 await assert.rejects(()=>db.submit(actor,{...depr,id:"d6",month:"2026-06"}),/INACTIVE/);
});
test("25 competing proposals cannot post the same asset transition twice",async t=>{
 const {db}=await register(t);
 const a=await db.submit(actor,addition);
 const b=await db.submit(actor,{...addition,id:"asset2"});
 await db.approve(reviewer,"asset1",a.digest);
 await assert.rejects(()=>db.approve(reviewer,"asset2",b.digest),/STALE_ASSET/);
 assert.equal((await db.read(actor,"asset2")).status,"PENDING");
 await assert.rejects(()=>db.submit(actor,{...addition,id:"asset3"}),/ASSET_EXISTS/);
 await assert.rejects(()=>db.submit(actor,{...addition,kind:"depreciate",id:"wrong",month:"2026-03"}),/INTERVAL/);
 await assert.rejects(()=>db.submit(actor,{...addition,kind:"dispose",id:"wrong",currency:"USD",proceeds:1}),/MIXED/);
});
test("25 RLS applies to table owner and 12 simultaneous submissions post once",async t=>{
 const {db,pool,tenant}=await register(t);
 const drafts=await Promise.all(Array.from({length:12},()=>db.submit(actor,addition)));
 assert.equal(new Set(drafts.map(x=>x.digest)).size,1);
 const postings=await Promise.all(drafts.map(a=>db.approve(reviewer,"asset1",a.digest)));
 assert.equal(new Set(postings.map(x=>x.receipt_sha256)).size,1);
 assert.equal(postings[0].sequence,1);
 assert.equal((await pool.query("SELECT id FROM hrb_finance.local_register WHERE tenant=$1",[tenant])).rows.length,0);
 const c=await pool.connect();
 try {
   await c.query("BEGIN");
   await c.query("SELECT set_config('hrb.financial_tenant',$1,true)",[tenant]);
   assert.equal((await c.query("SELECT id FROM hrb_finance.local_register")).rows.length,1);
   await c.query("SELECT set_config('hrb.financial_tenant','B',true)");
   assert.equal((await c.query("SELECT id FROM hrb_finance.local_register WHERE tenant=$1",[tenant])).rows.length,0);
   await c.query("ROLLBACK");
 } finally { c.release(); }
});
