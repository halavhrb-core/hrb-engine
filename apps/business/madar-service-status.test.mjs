import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readMadarServiceStatus } from "../../client/src/lib/madarServiceStatus.ts";
import { parseTenantAgentInvocation } from "../../shared/tenant-agent-intent.ts";
import { parseTenantCommand } from "../../shared/tenant-commands.ts";
const commit = "abcdef0123456789".repeat(2) + "12345678";
const version = { service:"hrb-engine", commit, email:"DO_NOT_ECHO" };
const deps = [{name:"database",state:"ok"},{name:"release_identity",state:"ok"}];
const ready = {ready:true, release:{commit}, dependencies:deps, unsafe:"DO_NOT_ECHO"};
const check = (health, v=version, code=200) => readMadarServiceStatus(async url =>
  url === "/ready" ? Response.json(health,{status:code}) : Response.json(v));
test("two fixed anonymous GETs return only a short identity and known statuses", async()=>{
  const calls=[];
  const output = await readMadarServiceStatus(async (path,opts)=>{
    calls.push([path,opts]);
    return Response.json(path==="/ready" ? ready : version);
  });
  assert.deepEqual(calls.map(([p])=>p),["/ready","/api/version"]);
  for (const [, opts] of calls) {
    assert.equal(opts.credentials,"omit");
    assert.equal(opts.cache,"no-store");
    assert.equal(opts.redirect,"error");
    assert.equal(opts.referrerPolicy,"no-referrer");
    assert.equal(opts.method,"GET");
    assert.equal(opts.body,undefined);
    assert.ok(opts.signal);
  }
  assert.match(output,/اجتازت الخدمة/);
  assert.match(output,/تستجيب/);
  assert.match(output,/abcdef012345/);
  assert.doesNotMatch(output,/DO_NOT_ECHO|6789/);
});
test("503 reports a readiness failure without pretending to repair it",async()=>{
  const result=await check({...ready,ready:false,dependencies:[{name:"database",state:"degraded"}]},version,503);
  assert.match(result,/لم تجتز/);
  assert.match(result,/مشكلة في الاتصال/);
});
test("timeout, redirect or non-JSON does not imply healthy or offline",async()=>{
  const result=await readMadarServiceStatus(async path=>{
    if(path==="/ready") throw Error("DO_NOT_ECHO");
    return new Response("<html>DO_NOT_ECHO</html>");
  });
  assert.match(result,/تعذّر التحقق/);
  assert.doesNotMatch(result,/DO_NOT_ECHO|اجتازت|لم تجتز/);
});
test("unknown, inconsistent or duplicate dependencies never give a positive result",async()=>{
  for(const obj of [null,{}, {...ready,dependencies:[...deps,deps[0]]},{...ready,dependencies:[null]}, {...ready,release:{commit:"x"}}])
    assert.doesNotMatch(await check(obj),/اجتازت الخدمة/);
  assert.doesNotMatch(await check(ready, version, 503),/اجتازت الخدمة/);
});
test("invalid version identity is never printed",async()=>{
  for(const v of [{...version,commit:"DO_NOT_ECHO"},{...version,service:"hrb-office"},{}])
    assert.doesNotMatch(await check(ready,v),/DO_NOT_ECHO|abcdef012345|اجتازت/);
});
test("all four UI prompts select a local agent and cannot activate a write command",()=>{
  const source=readFileSync(new URL("../../client/src/pages/TenantAdvisorPage.tsx",import.meta.url),"utf8");
  const labels=source.split("const teamPrompts = [")[1].split("] as const")[0];
  const prompts=[...labels.matchAll(/\["[^"]+", "([^"]+)"\]/g)].map(m=>m[1]);
  assert.deepEqual(prompts.map(p=>parseTenantAgentInvocation(p)?.role),["engine","maintenance","maintenance","dispatcher"]);
  for(const prompt of prompts) assert.equal(parseTenantCommand(prompt),null);
  assert.match(source,/localOnly && result.status === "PLATFORM_CHECK"/);
  assert.match(source,/filter\(turn => !turn.localOnly\)/);
});

test("Madar distinguishes the runtime readiness check from optional connector configuration", async () => {
  const health = { ...ready, dependencies: [
    ...deps, { name: "microsoft_identity", state: "ok", detail: "DO_NOT_ECHO" },
    { name: "maps_browser", state: "ok" }, { name: "maps_server", state: "closed" },
  ] };
  const report = await check(health);
  assert.match(report, /اجتازت الخدمة/);
  assert.match(report, /مايكروسوفت — مفعّلة والمفتاح موجود/);
  assert.match(report, /خرائط المتصفح — مكوّن العرض موجود/);
  assert.match(report, /خرائط الخادم — معطّلة/);
  assert.match(report, /لم يختبر/);
  assert.doesNotMatch(report, /DO_NOT_ECHO/);
  for (const [state, message] of [["unconfigured", "غير مهيّأة"], ["degraded", "خلل في الإعداد"], ["other", "غير متحقق"]]) {
    const output = await check({ ...ready, dependencies: [...deps, {name:"microsoft_identity",state}] });
    assert.ok(output.includes("مايكروسوفت — " + message));
    assert.match(output,/خرائط المتصفح — غير متحقق/);
  }
});

test("explicit alignment failures and inconsistent release details cannot certify readiness", async () => {
  const meta = { canonicalAligned: true, canonicalHead: commit, buildId: "build-1", assetDigest: "a".repeat(64) };
  const good = { ...ready, release: {commit, ...meta} };
  const current = { ...version, ...meta };
  assert.match(await check(good, current), /اجتازت الخدمة/);
  for (const mismatch of [{canonicalAligned:false}, {canonicalAligned:undefined}, {canonicalHead:undefined}, {canonicalHead:"b".repeat(40)}, {buildId:"build-2"}, {assetDigest:"b".repeat(64)}]) {
    assert.doesNotMatch(await check(good, { ...current, ...mismatch }), /اجتازت الخدمة/);
    assert.doesNotMatch(await check({ ...good, release: { ...good.release, ...mismatch } }, current), /اجتازت الخدمة/);
  }
});

test("optional status is unverified when duplicated and non-JSON content types are rejected", async () => {
  const ms = {name:"microsoft_identity", state:"ok"};
  const output = await check({ ...ready, dependencies: [...deps, ms, ms] });
  assert.match(output, /مايكروسوفت — غير متحقق/);
  assert.doesNotMatch(output, /مايكروسوفت — مفعّلة والمفتاح موجود/);
  const malformed = await readMadarServiceStatus(async path => new Response(
    JSON.stringify(path === "/ready" ? ready : version), {headers: {"content-type":"application/jsonp"}}));
  assert.doesNotMatch(malformed, /اجتازت الخدمة/);
});
