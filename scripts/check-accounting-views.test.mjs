// Run with Node 22+, TypeScript and zod as installed by the project.
// No database or HTTP connection is made. SQL is captured before execution.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { compileFunction } from "node:vm";
import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";

const require = createRequire(import.meta.url);
const compile = (path, extra="") => {
  const source = readFileSync(new URL("../"+path, import.meta.url),"utf8")+extra;
  if (process.env.HRB_BABEL_BUNDLE) {
    const babel = require(process.env.HRB_BABEL_BUNDLE);
    return babel.babelTransform(source, path, false, [], []).code;
  }
  const ts = require("typescript");
  const result = ts.transpileModule(source, { fileName:path, reportDiagnostics:true,
    compilerOptions: { module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022, jsx:ts.JsxEmit.ReactJSX }});
  assert.deepEqual(result.diagnostics, []);
  return result.outputText;
};
function load(code, modules) {
  const out={};
  compileFunction(code, ["exports","require"])(out, name=>{
    assert.ok(Object.hasOwn(modules,name),"Unexpected module "+name);
    return modules[name];
  });
  return out;
}
const dateRange = { from:"2026-01-01", to:"2026-01-31", page:1 };
const defaultArgs = {...dateRange, accountId:8};
const ctx = {tenantId:"tenant-A",user:{id:1}};
const sid=JSON.stringify([ctx.tenantId,ctx.user.id]);
const routerCode=compile("server/routers/accountingViews.ts");
function harness(result=[]) {
  const calls=[];
  const run={async execute(query) {
    calls.push(query);
    if (result instanceof Error) throw result;
    return {rows:result};
  }};
  const modules={
    "zod":{z}, "@trpc/server":{TRPCError:class extends Error {constructor({message,code}){super(message);this.code=code;}}},
    "drizzle-orm":{sql:(strings,...args)=>({text:strings.join("?").replace(/\s+/g," ").trim(),args})},
    "./_helpers":{requireDb:async()=>run},
    "../_core/trpc":{admittedEnterpriseProcedure:(...scope)=>{
      assert.deepEqual(scope,["accounting","accounting"]);
      return {input:schema=>({query:fn=>async (value,context=ctx)=>fn({ctx:context,input:schema.parse(value)})})};
    }}
  };
  return {views:load(routerCode,modules).accountingViews,calls};
}
const journal={opening:"2500.00",debit:"100.25",credit:"50.00",closing:"2550.25",total:2,lines:[
  {id:1,day:"2026-01-20",entry:"A-1",description:"حركة اختبار",debit:"100.25",credit:"0.00"},
  {id:2,day:"2026-01-19",entry:"A-2",description:"حركة عكسية",debit:"0.00",credit:"50.00"}
]};
const invoices={total:2,missing:1,recorded:"13.50",lines:[
 {id:1,day:"2026-01-20",number:"A-1",status:"sent",amount:"100.00",tax:"13.50"},
 {id:2,day:"2026-01-20",number:"A-2",status:"paid",amount:"20.00",tax:null}
]};

test("all three routes use the accounting admission gate and are mounted",()=>{
  assert.deepEqual(Object.keys(harness().views),["statementAccounts","postedStatement","invoiceTaxes"]);
  assert.match(compile("server/routers/accounting.ts"),/\.\.\..*accountingViews/);
});
test("reject tenant and user overrides and invalid dates, pages or IDs before SQL",async()=>{
  const {views,calls}=harness();
  for (const bad of [{tenantId:"tenant-B"},{userId:2},{from:"2026-02-30"},{to:"2025-12-31"},{page:0},{page:1.2}]) {
    await assert.rejects(views.invoiceTaxes({...dateRange,...bad}));
    await assert.rejects(views.postedStatement({...defaultArgs,...bad}));
  }
  for(const accountId of [0,-1,1.2,"8",null]) await assert.rejects(views.postedStatement({...dateRange,accountId}));
  await assert.rejects(views.statementAccounts({tenantId:"tenant-B"}));
  assert.equal(calls.length,0);
});
test("directory uses only server scope, including when a second session requests the same input",async()=>{
  const {views,calls}=harness();
  const a=await views.statementAccounts({});
  const b=await views.statementAccounts({},{tenantId:"tenant-B",user:{id:2}});
  assert.equal(a.session,sid);
  assert.notEqual(a.session,b.session);
  assert.deepEqual(a.accounts,[]);
  assert.deepEqual(calls.map(c=>c.args),[["tenant-A"],["tenant-B"]]);
  assert.match(calls[0].text,/WHERE tenant_id = \?/);
  assert.doesNotMatch(calls[0].text,/LIKE|1120|1210|2120|SELECT \*/i);
});
test("posted account query requires both tenant bindings, posted status, ordered inclusive period, full totals and offset",async()=>{
  const {views,calls}=harness([journal]);
  const output=await views.postedStatement(defaultArgs);
  await views.postedStatement({...defaultArgs,from:"2026-02-01",to:"2026-02-28",page:2},{tenantId:"tenant-B",user:{id:1}});
  assert.deepEqual(calls[0].args,["tenant-A",8,"tenant-A",dateRange.to,dateRange.from,0,dateRange.from]);
  assert.deepEqual(calls[1].args,["tenant-B",8,"tenant-B","2026-02-28","2026-02-01",25,"2026-02-01"]);
  assert.match(calls[0].text,/FROM accounts WHERE tenant_id = \? AND id = \?/);
  assert.match(calls[0].text,/jl.account_id = a.id .*je.id = jl.entry_id AND je.tenant_id = a.tenant_id/);
  assert.match(calls[0].text,/WHERE je.tenant_id = \? AND je.status = 'posted' AND je.date <= \?/);
  assert.match(calls[0].text,/FROM posted WHERE day >= \?/);
  assert.match(calls[0].text,/FROM posted WHERE day < \?/);
  assert.match(calls[0].text,/SUM\(debit-credit\),0\)::text FROM posted\) AS closing/);
  assert.match(calls[0].text,/ORDER BY day DESC, id DESC LIMIT 25 OFFSET \?/);
  assert.equal(output.closing,"2550.25");
});
test("missing and unavailable account and database failures never become zero balances",async()=>{
  await assert.rejects(harness().views.postedStatement(defaultArgs),{code:"NOT_FOUND"});
  await assert.rejects(harness(new Error("test outage")).views.statementAccounts({}),/test outage/);
  await assert.rejects(harness([{...journal,closing:"NaN"}]).views.postedStatement(defaultArgs));
  await assert.rejects(harness([{...journal,credit:null}]).views.postedStatement(defaultArgs));
});
test("invoice tax comes from recorded values; unknown tax stays null, drafts and cancellations excluded",async()=>{
  const {views,calls}=harness([invoices]);
  const r=await views.invoiceTaxes(dateRange);
  assert.deepEqual(calls[0].args,["tenant-A",dateRange.from,dateRange.to,0]);
  assert.match(calls[0].text,/FROM invoices WHERE tenant_id = \? AND status IN \('sent','paid','overdue'\)/);
  assert.match(calls[0].text,/createdat >= \?::date AND createdat < \(\?::date \+ 1\)/);
  assert.match(calls[0].text,/SUM\(tax\)::text AS recorded/);
  assert.doesNotMatch(calls[0].text,/COALESCE\(tax|0\.15|0\.025|INSERT|UPDATE|DELETE/i);
  assert.equal(r.lines[1].tax,null);
  assert.equal(r.recorded,"13.50");
});

const viewPath="client/src/pages/accounting/";
const viewCode=compile(viewPath+"StatementView.tsx","\nexport {money,balance,Entries,Ledger,InvoiceTax};");
function scene(overrides={}) {
  const _jsx=(tag,props)=>({tag,props});
  const query=data=>({useQuery:()=>({data,...overrides})});
  const modules={
    react:{useState:value=>[typeof value==="function"?value():value,()=>{}]},
    "react/jsx-runtime":{jsx:_jsx,jsxs:_jsx,Fragment:"fragment"},
    "@/lib/trpc":{trpc:{auth:{me:query({tenantId:ctx.tenantId,id:1})}, accounting:{
      statementAccounts:query({session:sid,accounts:[]}),
      postedStatement:query({session:sid,...journal}),
      invoiceTaxes:query({session:sid,...invoices})
    }}}
  };
  const ui=load(viewCode,modules);
  modules["./StatementView"]=ui;
  return {ui,modules};
}
function render(node) {
  if(node==null||typeof node==="boolean")return "";
  if(Array.isArray(node))return node.map(render).join(" ");
  if(typeof node!=="object")return String(node);
  return typeof node.tag==="function"?render(node.tag(node.props)):render(node.props.children);
}
const scope={session:sid,period:dateRange,accountId:8};
test("three page components render Arabic content and handle empty account lists",()=>{
  const {modules}=scene();
  for (const [name,title] of [["BankAccounts","البنوك"],["FixedAssets","مجمّع الإهلاك"],["TaxZakat","حساب الزكاة"]]){
    const text=render(load(compile(viewPath+name+".tsx"),modules).default());
    assert.ok(text.includes(title));
    assert.match(text,/دليل الحسابات فارغ/);
    assert.doesNotMatch(text,/In Development|قيد التطوير|قيد الربط/);
  }
});
test("render exact decimals, directional balances, invoice gaps and missing tax",()=>{
  const {ui}=scene();
  assert.equal(ui.money("123456789012345678.09"),"123,456,789,012,345,678.09");
  assert.equal(ui.balance("-60.25"),"60.25 دائن");
  assert.equal(ui.balance("0"),"0.00");
  assert.match(render(ui.Entries(scope)),/2,550.25 مدين/);
  assert.match(render(ui.InvoiceTax(scope)),/غير مسجلة/);
  assert.match(render(ui.InvoiceTax(scope)),/بعض القيم مفقودة/);
});
test("stale rows cannot render in progress, on error, or under a different tenant or account owner",()=>{
  for (const state of [{isFetching:true},{isError:true},{data:{...journal,session:'["tenant-B",1]'}},{data:{...journal,session:'["tenant-A",2]'}}]) {
    const {ui}=scene(state);
    const text=render(ui.Entries(scope));
    assert.doesNotMatch(text,/حركة اختبار/);
    assert.match(text,/تعذرت|جارٍ تحميل/);
  }
});
test("empty ledger preserves opening and closing balances, empty invoices state explicit",()=>{
  const {ui}=scene({data:{session:sid,opening:"20",debit:"0",credit:"0",closing:"20",total:0,lines:[]}});
  assert.match(render(ui.Entries(scope)),/لا توجد حركات مرحّلة/);
  assert.match(render(ui.Entries(scope)),/20.00 مدين/);
  assert.match(render(ui.InvoiceTax(scope)),/لا توجد فواتير/);
});

test("reject contradictory balances and summaries, preserving exact decimal strings",async()=>{
  await assert.rejects(harness([{...journal,closing:"2550.24"}]).views.postedStatement(defaultArgs));
  await assert.rejects(harness([{...invoices,missing:2}]).views.invoiceTaxes(dateRange));
  const large={...journal,opening:"123456789012345678.09",closing:"123456789012345728.34"};
  assert.equal((await harness([large]).views.postedStatement(defaultArgs)).closing,large.closing);
});
