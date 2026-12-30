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
