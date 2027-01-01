import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { verifyRecognizedRegistration } from "../../server/integrations/wathqCommercialRegistration.ts";

// Only synthetic data, an injected in-memory transport, and a one-use fixture grant.
const input = {
  recognitionId: "00000000-0000-4000-8000-000000000001",
  requestId: "00000000-0000-4000-8000-000000000002",
  unifiedNumber: "٧٠٠٠٠٠٠٠٠٠", confirmWathqLookup: true,
};
const number = "7000000000";
const session = { tenantId: "sample", user: { tenantId: "sample", role: "admin", status: "active", id: 1 } };
const row = { tenant_id: "sample", id: input.recognitionId, identifier_kind: "UNIFIED_REGISTRATION",
  identifier_hash: createHash("sha256").update(number).digest("hex") };
const scope = { tenantId: "sample", enabledModules: ["settings"], permissions: ["settings"] };
const payload = { crNationalNumber: number, name: "منشأة تجريبية", status: { id: 2, name: "معلق" },
  headquarterCityName: "مدينة تجريبية", activities: [{ id: "999999", name: "نشاط تجريبي" }] };
function fixture(response = () => Response.json(payload)) {
  const calls = [];
  let used = false;
  const gates = {
    enabled: true, appScope: "business", access: async () => scope,
    admission: async () => ({ status: "APPROVED", allowed: true }),
    recognition: async () => row,
    consumeApproval: async lookup => {
      if (used) return null;
      used = true;
      return { ...lookup, transferApproved: true, quotaApproved: true, apiKey: "fixture-only", expiresAtMs: Date.now()+5000 };
    },
  };
  const run = (overrides = {}, data = input, actor = session) =>
    verifyRecognizedRegistration(actor, data, { ...gates, ...overrides }, async (...args) => {
      calls.push(args);
      return response();
    });
  return { gates, run, calls };
}

test("one exact Wathq Arabic GET, no cookies, cache, redirects or raw identifiers in the result", async () => {
  const f = fixture(() => Response.json({ ...payload, owners: ["secret"], registration: number }));
  const result = await f.run();
  assert.equal(result.ok, true);
  assert.equal(result.source, "WATHQ_CR_INFO");
  assert.deepEqual(result.registration.status, payload.status);
  assert.deepEqual(result.registration.activities, payload.activities);
  assert.doesNotMatch(JSON.stringify(result), /secret|7000000000|fixture-only|governmentVerified/);
  const [[url, options]] = f.calls;
  assert.equal(url, "https://api.wathq.sa/commercial-registration/info/7000000000?language=ar");
  assert.equal(options.method, "GET");
  assert.equal(options.redirect, "error");
  assert.equal(options.cache, "no-store");
  assert.equal(options.credentials, "omit");
  assert.equal(options.body, undefined);
  assert.ok(options.signal instanceof AbortSignal);
  assert.deepEqual(options.headers, { Accept: "application/json", apiKey: "fixture-only" });
  assert.equal((await f.run()).code, "APPROVAL_REQUIRED");
  assert.equal(f.calls.length, 1);
});

test("no implicit calls, scope drift, platform cross-over, delegated role or disabled user", async () => {
  const f = fixture();
  for (const change of [{enabled:false},{enabled:undefined},{appScope:"office"},{appScope:undefined}])
    assert.equal((await f.run(change)).code, "DISABLED");
  for (const change of [{role:"user"},{status:"suspended"},{tenantId:"another"},{id:0}])
    assert.equal((await f.run({},input,{...session,user:{...session.user,...change}})).code, "DENIED");
  for (const tenantId of ["default","platform","1",""])
    assert.equal((await f.run({},input,{tenantId,user:{...session.user,tenantId}})).code,"DENIED");
  assert.equal(f.calls.length,0);
});

test("personal identifiers, legacy CR, malformed numbers, extra fields and missing consent are refused", async () => {
  const f = fixture();
  for (const unifiedNumber of ["١٠٠٠٠٠٠٠٠٠","2000000000","4000000000","70000","7/abcd","7000000000?x=1"])
    assert.equal((await f.run({}, {...input, unifiedNumber})).code,"UNIFIED_NUMBER_REQUIRED");
  for (const change of [{confirmWathqLookup:false},{confirmWathqLookup:undefined},{requestId:""},{apiKey:"injected"},{tenantId:"other"}])
    assert.equal((await f.run({}, {...input, ...change})).code,"INVALID_REQUEST");
  assert.equal(f.calls.length,0);
});

test("require active entitlements, admission and the matching local customer hash", async () => {
  const f=fixture();
  for (const change of [{permissions:[]},{enabledModules:[]},{tenantId:"other"}])
    assert.equal((await f.run({access:async()=>({...scope,...change})})).code,"DENIED");
  for (const data of [{status:"REVOKED",allowed:true},{status:"APPROVED",allowed:false}])
    assert.equal((await f.run({admission:async()=>data})).code,"DENIED");
  for (const change of [{tenant_id:"other"},{id:input.requestId},{identifier_hash:"wrong"},{identifier_kind:"NATIONAL_ID"}])
    assert.equal((await f.run({recognition:async()=>({...row,...change})})).code,"DENIED");
  assert.equal((await f.run({recognition:async()=>{throw Error("private error")}})).code,"DENIED");
  assert.equal(f.calls.length,0);
});

test("single-use grant binds actor, subject, tenant, request, purpose, transfer and quota", async () => {
  for (const change of [{tenantId:"other"},{operation:"other"},{userId:2},{recognitionId:input.requestId},{requestId:input.recognitionId},
    {identifierHash:"wrong"},{transferApproved:false},{quotaApproved:false},{expiresAtMs:0},{apiKey:""},{apiKey:"bad\nheader"}]) {
    const f = fixture();
    assert.equal((await f.run({consumeApproval:async lookup=>({...await f.gates.consumeApproval(lookup),...change})})).code,"APPROVAL_REQUIRED");
    assert.equal(f.calls.length,0);
  }
});

test("simultaneous replay can spend at most one fixture approval", async () => {
  const f=fixture();
  const replies=await Promise.all([f.run(),f.run()]);
  assert.deepEqual(replies.map(r=>r.ok).sort(),[false,true]);
  assert.equal(f.calls.length,1);
});

for (const [status,code] of [[400,"REJECTED"],[401,"AUTH_FAILED"],[403,"AUTH_FAILED"],[404,"NOT_FOUND"],
                             [429,"QUOTA_EXCEEDED"],[503,"UNAVAILABLE"],[302,"UNAVAILABLE"]]) {
  test("HTTP "+status+" is inconclusive, never retried, and returns no provider body",async()=>{
    const f=fixture(()=>new Response("private message",{status}));
    assert.deepEqual(await f.run(),{ok:false,code});
    assert.equal(f.calls.length,1);
  });
}

test("invalid, oversized, ambiguous, or mismatched responses never verify a record", async () => {
  for (const body of [null, {}, {...payload,crNationalNumber:"7000000001"}, {...payload,status:null},
    {...payload,activities:[{id:"x"}]}, {...payload,name:"ab\u202ecd"}, {...payload,extra:"x".repeat(262144)}]) {
    assert.equal((await fixture(()=>Response.json(body)).run()).code,"INVALID_RESPONSE");
  }
  assert.equal((await fixture(()=>new Response(JSON.stringify(payload))).run()).code,"INVALID_RESPONSE");
  assert.equal((await fixture(()=>new Response("{",{headers:{"Content-Type":"application/json"}})).run()).code,"INVALID_RESPONSE");
});

test("no URL, key or provider detail escapes transport exceptions", async () => {
  const f=fixture(()=>{throw new Error("fixture-only "+number)});
  assert.deepEqual(await f.run(),{ok:false,code:"UNAVAILABLE"});
  assert.equal(f.calls.length,1);
});
