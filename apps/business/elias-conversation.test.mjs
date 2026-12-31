import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkText, readReply, postMessage, ChatIssue } from "../../client/src/components/eliasConversation.ts";

const load = path => readFileSync(new URL("../../client/src/" + path, import.meta.url), "utf8");
const panel = load("components/OwnerN8nChat.tsx");
const page = load("pages/admin/AgentConsole.tsx");
const url = { webhookUrl: "/api/owner/chat" };
const valid = { receipt: "401", bridge: "HRB_OWNER_ELIAS_V1", output: "فحص شات إلياس رقم 402\nتفاصيل الفحص" };
const send = (question = checkText) => postMessage(url, "test-session-only", question, new AbortController().signal);

test("the owner sees one chat above the folded controls", () => {
  assert.equal(page.match(/<OwnerN8nChat \/>/g)?.length, 1);
  assert.match(page, /<OwnerN8nChat \/>[\s\S]*?<details className=[^>]+>[\s\S]*?<OwnerCoordinatorStatus \/>[\s\S]*?<\/details>/);
  assert.equal(panel.match(/<textarea\b/g)?.length, 1);
  assert.match(panel, /!denied && configuration\?\.eliasUrl && !connected && !busy && \(issue \|\| !ready\)/);
  assert.doesNotMatch(panel, /dangerouslySetInnerHTML|localStorage|sessionStorage|document\.cookie|window\.open/);
  assert.match(panel, /role="log"/);
  assert.match(panel, /onClick=\{\(\) => void send\(true\)\}/);
  assert.match(panel, /if \(check && result\.report\) setConnected\(true\)/);
  assert.match(panel, /session\.current \|\|= crypto\.randomUUID\(\)/);
  assert.match(panel, /receipts\.current\.has\(result\.receipt\)/);
  assert.match(panel, /if \(failure\.denied\)[\s\S]*?setTurns\(\[\]\)/);
});

test("verification requires two distinct references, plain assistant output is insufficient", () => {
  const reply=readReply({...valid, discardedField:"excluded"}, true);
  assert.deepEqual(reply, { receipt: "401", report: "402", output: valid.output });
  for (const invalid of [null, {}, [], {output:"OK"}, {...valid, receipt: 401}, {...valid, receipt:"401/2"},
    {...valid,receipt:"0"}, {...valid,bridge:"other"}, {...valid,output:"رد مختصر"},
    {...valid,output:"فحص شات إلياس رقم 401"}, {...valid,output:"فحص شات إلياس رقم 402a"},
    {...valid,output:"فحص شات إلياس رقم 0"}]) {
      assert.throws(() => readReply(invalid,true),ChatIssue);
  }
});

test("every user turn requires a reply from the same integration", () => {
  assert.deepEqual(readReply({...valid,output:"  أهلاً  "},false), {receipt:"401",output:"أهلاً"});
  for(const invalid of [{output:"مرحبا"}, {...valid,output:" "}, {...valid,output:"x".repeat(20001)}])
    assert.throws(()=>readReply(invalid,false),ChatIssue);
});

test("same-origin chat uses one session and sends no previous turns",async t=>{
  const requests=[];
  t.mock.method(globalThis,'fetch',async (path, options)=>{
    requests.push({path,options});
    return Response.json(requests.length===1?valid:{...valid,receipt:"403",output:"رد"});
  });
  assert.equal((await send()).report,"402");
  assert.equal((await send("  سؤال  ")).output,"رد");
  assert.equal(requests.length,2);
  for (const [i,{path,options}] of requests.entries()) {
    assert.equal(path,url.webhookUrl);
    assert.equal(options.method,"POST");
    assert.equal(options.redirect,"error");
    assert.equal(options.cache,"no-store");
    assert.equal(options.credentials,"same-origin");
    assert.ok(options.signal instanceof AbortSignal);
    assert.deepEqual(JSON.parse(options.body),{
      action:"sendMessage",sessionId:"test-session-only",chatInput:i?"سؤال":"فحص الشات",
      metadata:{externalProcessingApproved:true},
    });
  }
});

test("invalid text, denied access, server errors and untyped replies never silently resend",async t=>{
  let count=0, status=403;
  t.mock.method(globalThis,"fetch",async ()=>{
    count++;
    return new Response("internal detail",{status});
  });
  for(const q of ["   ","a".repeat(8001)]) await assert.rejects(send(q),ChatIssue);
  assert.equal(count,0);
  for(const s of [400,401,403,413,502,503,200]) {
    status=s;
    await assert.rejects(send(),e=>e instanceof ChatIssue && e.denied===[401,403].includes(s)
      && e.notSent===[400,413].includes(s) && !e.message.includes("internal detail"));
  }
  assert.equal(count,7);
});

test("a single n8n item must satisfy the same receipt and report checks as a direct reply", async t => {
  const responses = [[valid], [{ ...valid, output: " تم الفحص ", receipt: "403" }]];
  const requests = [];
  t.mock.method(globalThis, "fetch", async (path, init) => {
    requests.push(JSON.parse(init.body).chatInput);
    return Response.json(responses.shift());
  });
  assert.deepEqual(await send(), { output: valid.output, receipt: "401", report: "402" });
  assert.deepEqual(await send("كيف حال الربط؟"), { output: "تم الفحص", receipt: "403" });
  assert.deepEqual(requests, [checkText, "كيف حال الربط؟"]);
});

test("ambiguous, incomplete or cross-workflow n8n items cannot verify the chat", () => {
  for (const value of [[], [null], [[valid]], [valid, valid], [{ json: valid }],
    [{ ...valid, bridge: "other" }], [{ ...valid, receipt: "402" }],
    [{ ...valid, output: "OK" }], [{ ...valid, receipt: null }]]) {
    assert.throws(() => readReply(value, true), ChatIssue);
  }
});

test("the recovery action is visible without opening a disclosure and only uses authenticated settings", () => {
  const gate = panel.indexOf("!denied && configuration?.eliasUrl && !connected && !busy && (issue || !ready)");
  const link = panel.indexOf("href={configuration.eliasUrl}");
  const retry = panel.indexOf("إعادة محاولة الاتصال");
  assert.ok(gate > 0 && link > gate && retry > link);
  assert.doesNotMatch(panel.slice(gate, retry), /<details|<summary|[\s"]hidden\b|clipboard|window\.open/);
  assert.match(panel.slice(link, retry), /target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"/);
  assert.match(panel.slice(link, retry), /لن تُنقل رسائلك/);
  assert.match(panel.slice(link, retry), /setVersion\(value => value \+ 1\)/);
  assert.match(panel,/if \(failure\.denied\) \{\s*setTurns\(\[\]\);\s*setDraft\(""\);/);
  assert.equal(panel.match(/setConnected\(true\)/g)?.length,1);
  assert.doesNotMatch(panel,/لم يكتمل ربط الخادم بإلياس|https:\/\/[^/]+\.app\.n8n\.cloud/);
});

test("a retry only reads the protected endpoint and never sends the conversation", async t => {
  const { readOwnerStatus, privateAgentLink } = await import("../../client/src/components/eliasConversation.ts");
  const url = "https://test-space.app.n8n.cloud/assistant/agents/TestId";
  const calls = [];
  t.mock.method(globalThis, "fetch", async (path, init) => {
    calls.push([path,init]);
    return Response.json({configured:false, streaming:false, eliasUrl:url, secret:"excluded", connected:true});
  });
  for (let i=0; i<2; i++) {
    const signal = new AbortController().signal;
    const data = await readOwnerStatus(signal);
    assert.deepEqual(data, {configured:false, streaming:false, eliasUrl:url});
    assert.equal(privateAgentLink(data.eliasUrl), url);
    const [path, opts] = calls[i];
    assert.equal(path,"/api/owner/chat/status");
    assert.equal(opts.method,"GET");
    assert.equal(opts.signal,signal);
    assert.equal(opts.credentials,"same-origin");
    assert.equal(opts.cache,"no-store");
    assert.equal(opts.redirect,"error");
    assert.equal(opts.referrerPolicy,"no-referrer");
    assert.equal(opts.body,undefined);
  }
  assert.equal(calls.length,2);
});

test("no recovery link or enabled chat from an unauthorized, malformed or unavailable status", async t => {
  const { readOwnerStatus } = await import("../../client/src/components/eliasConversation.ts");
  const item = {configured:true, streaming:false, eliasUrl:"https://demo.app.n8n.cloud/assistant/agents/Test"};
  let response;
  t.mock.method(globalThis,"fetch",async()=>response);
  for (const status of [401,403,503]) {
    response=Response.json(item,{status});
    await assert.rejects(readOwnerStatus(new AbortController().signal), e => e instanceof ChatIssue && e.denied===(status!==503));
  }
  for(const bad of [null, [item], {}, {...item,streaming:"false"}, {...item,configured:1}]) {
    response=Response.json(bad);
    await assert.rejects(readOwnerStatus(new AbortController().signal),ChatIssue);
  }
  response=new Response(JSON.stringify(item),{headers:{"content-type":"text/html"}});
  await assert.rejects(readOwnerStatus(new AbortController().signal),ChatIssue);
});

test("only direct secure conversation paths survive the client-side recovery boundary", async () => {
  const { privateAgentLink } = await import("../../client/src/components/eliasConversation.ts");
  const good="https://demo.app.n8n.cloud/assistant/agents/id_A-5";
  assert.equal(privateAgentLink(good),good);
  for (const value of [undefined, null, true, good+"?draft=hidden", good+"#fragment", good+"/",
    good.replace("https:", "http:"), good.replace("demo.","user@demo."), good.replace("demo.","bad.demo."),
    good.replace(".cloud/",".cloud.example/"), good.replace("assistant","projects/abc"),
    good.replace("assistant/agents","webhook"),good.replace("id_A-5",".."),good.replace("id_A-5","x".repeat(65))]) {
    assert.equal(privateAgentLink(value),undefined);
  }
});

import { teamSummary } from "../../client/src/components/eliasConversation.ts";

const handoff = [
  "لم يُغلق البلاغ.",
  "حصيلة الفريق",
  "المشاركة — مسؤول الاستدعاءات",
  "الدليل — ورد بلاغان متطابقان",
  "المتابعة — اختبر إصلاح السبب قبل الإغلاق",
];

test("team summary keeps the answer and distinguishes participation, evidence and follow-up", () => {
  const summary = teamSummary(handoff.join("\r\n"));
  assert.equal(summary.body, handoff[0]);
  assert.deepEqual(summary.items.map(({label, value}) => label + " — " + value), handoff.slice(2));
  assert.equal(teamSummary(handoff.slice(1).join("\n")).body, "");
  assert.equal(teamSummary("فحص شات إلياس رقم 402"), undefined);
});

test("ambiguous, clipped, reordered or misleading summaries stay ordinary text", () => {
  for (const lines of [handoff.slice(0, -1), [...handoff, "إضافة"], [...handoff, ...handoff],
    handoff.toSpliced(2, 1, "المشاركة —  "), handoff.toSpliced(2, 1, handoff[3]),
    handoff.toSpliced(3, 1, "الدليل — " + "س".repeat(601)),
    handoff.toSpliced(3, 1, "الدليل — مثال\u202e")]) {
    assert.equal(teamSummary(lines.join("\n")), undefined);
  }
});

test("team replies are display-only and untrusted fields are escaped by React", () => {
  const ui = panel.slice(panel.indexOf("function OwnerAnswer"), panel.indexOf("export default function OwnerN8nChat"));
  assert.match(ui, /row.specialist === undefined && !row.report/);
  assert.match(ui, /<dd [^>]*>\{value\}<\/dd>/);
  assert.match(ui, /إيصال الرد يثبت وصول الرسالة فقط/);
  assert.doesNotMatch(ui, /dangerouslySetInnerHTML|fetch\(|postMessage\(|onClick|href=|setDraft|setTurns/);
  const input = handoff.toSpliced(3, 1, "الدليل — <b>غير متحقق</b>");
  assert.equal(teamSummary(input.join("\n")).items[1].value, "<b>غير متحقق</b>");
});
