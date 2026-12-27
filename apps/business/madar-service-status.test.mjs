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
