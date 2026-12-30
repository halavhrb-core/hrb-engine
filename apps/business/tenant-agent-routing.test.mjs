// Run offline with Node 24: node --test apps/business/tenant-agent-routing.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { test } from "node:test";
import { TENANT_COMMANDS, parseTenantCommand } from "../../shared/tenant-commands.ts";
import { isTenantAgentInvocation } from "../../shared/tenant-agent-intent.ts";
import { routeTenantAgent, withoutTenantAgentHistory } from "../../server/services/tenantAgentRouting.ts";

const all = ["maintenance", "inventory", "accounting", "monitoring", "locations"];
function scope({modules=all, permissions=all, role="user", status="active", tenantId="store-a"}={}) {
  const seen=[];
  return {
    tenantId, user: {tenantId, status, role}, seen,
    async admit(){seen.push("admit")},
    async dashboard(){seen.push("dashboard");return {tenantId, enabledModules:["dashboard",...modules], permissions:["dashboard",...permissions]}},
    async maintenance(){seen.push("maintenance");return {tenantId}},
    async readiness(){seen.push("readiness");return {tenantId,active:true,ready:2,total:5}},
  };
}

test("the advisor runs native commands and their secret guard first; external processing still uses its own gates", () => {
  const src=readFileSync(new URL("../../server/routers/tenantAdvisor.ts", import.meta.url),"utf8");
  assert.doesNotThrow(()=>stripTypeScriptTypes(src));
  const ask=src.slice(src.indexOf("ask: tenantProcedure"));
  let last=-1;
  for (const fragment of [
    "await handleTenantCommand(ctx,input)", "if(commandResult) return commandResult",
    "await routeTenantAgent(input.message", "admit: () => assertLegalDataAdmission(ctx.tenantId)",
    'assertEnterpriseAccess(ctx.user, "dashboard", "dashboard")',
    'assertEnterpriseAccess(ctx.user, "maintenance", "inventory")',
    "if (agentReply) return agentReply", "await assertUserConsent", "withoutTenantAgentHistory(input.history)",
    "...providerHistory.map", "assertExternalTextAllowed(", "await hrbChatCompletion(", "...providerHistory.map",
  ]) {
    const next=ask.indexOf(fragment,last+1);
    assert.ok(next>last, fragment);
    last=next;
  }
  assert.equal(ask.match(/input\.history/g)?.length,1);
  assert.match(ask,/await tenantContext\(ctx\.tenantId\)/);
});
for(const command of TENANT_COMMANDS) test("native aliases still take precedence for "+command.id,async()=>{
  for(const phrase of command.aliases){
    const ctx=scope();
    assert.equal(parseTenantCommand(phrase)?.command.id,command.id);
    assert.equal(await routeTenantAgent(phrase,ctx),null);
    assert.deepEqual(ctx.seen,[]);
  }
});
test("ordinary advisor requests are untouched",async()=>{
  for(const message of ["كيف أنظم صيانة الفروع؟","كيف أرفع بلاغًا إلى مسؤول الصيانة؟","المحرك الذكيّات","مسؤول الصيانةالآن","كيف أحسن المبيعات؟",""]){
    const ctx=scope();
    assert.equal(await routeTenantAgent(message,ctx),null);
    assert.deepEqual(ctx.seen,[]);
  }
});
test("explicit local maintenance triage checks its own access and does not echo input or claim execution", async()=>{
  const ctx=scope();
  const r=await routeTenantAgent("استدعِ مسؤول الصّيانة، ثلاجة بموقع TEST-NAME",ctx);
  assert.deepEqual(ctx.seen,["admit","dashboard","maintenance"]);
  assert.equal(r.status,"LOCAL_READY");assert.equal(r.provider,"HRB Internal");
  assert.equal(r.correlationId,null);assert.ok(!r.receipt&&!r.command);
  assert.match(r.response,/عاجلة للتبريد/);assert.match(r.response,/لم يُفتح/);
  assert.doesNotMatch(r.response,/TEST-NAME/);
});
test("colloquial spellings and engine handoff use the same guarded triage",async()=>{
  for(const prefix of ["مسول الصيانه","شغّل مسؤول الصيانة","مسؤول الاستدعاءات","وكيل المحرك الذكي","المحرّك الذكي"]){
    const ctx=scope();
    const r=await routeTenantAgent(prefix+"، يوجد دخان من الثلاجة",ctx);
    assert.match(r.response,/خطر محتمل/);assert.doesNotMatch(r.response,/عاجلة للتبريد/);
    assert.equal(ctx.seen.at(-1),"maintenance");
  }
});
test("no platform, default, inactive, missing or mismatched tenant access",async()=>{
  for(const ctx of [scope({tenantId:"platform"}),scope({tenantId:"DEFAULT"}),scope({tenantId:"1"}),scope({status:"suspended"}),scope({tenantId:""}),{...scope(),tenantId:"store-b"}]){
    assert.equal((await routeTenantAgent("مسؤول الصيانة",ctx)).status,"BLOCKED");assert.deepEqual(ctx.seen,[]);
  }
});
test("admission and enterprise failures never fall through to an external provider",async()=>{
  for(const key of ["admit","dashboard","maintenance"]){
    const ctx=scope();
    ctx[key]=async()=>{throw new Error("forbidden")};
    await assert.rejects(routeTenantAgent("وكيل المحرك الذكي، عطل",ctx),/forbidden/);
  }
});
test("foreign access results and missing dashboard permission fail closed", async()=>{
  const a=scope(),b=scope(),c=scope();
  a.dashboard=scope({tenantId:"other"}).dashboard.bind(scope());
  b.maintenance=async()=>({tenantId:"other"});
  c.dashboard=async()=>({tenantId:c.tenantId,enabledModules:["dashboard","maintenance"],permissions:["inventory"]});
  for(const ctx of [a,b,c]) assert.equal((await routeTenantAgent("مسؤول الصيانة",ctx)).status,"BLOCKED");
});
test("maintenance requires the package and inventory permission for each role",async()=>{
  for(const role of ["admin","user"]) for(const access of [{modules:["inventory"]},{permissions:["maintenance"]}]){
    const ctx=scope({role,...access});
    assert.equal((await routeTenantAgent("مسؤول الاستدعاءات، صيانة",ctx)).status,"BLOCKED");
    assert.doesNotMatch((await routeTenantAgent("المحرك الذكي",ctx)).response,/للأجهزة|استدعاء فني/);
  }
});
test("dispatcher suggests only permitted native command labels, never executes an embedded command",async()=>{
  const r=await routeTenantAgent("مسؤول الاستدعاءات، افحص الكاميرات",scope());
  assert.match(r.response,/افحص الكاميرات/);assert.doesNotMatch(r.response,/سجل جهاز|المخزون|اربط بث الهاتف/);
  assert.ok(!r.receipt&&!r.command);
  const denied=await routeTenantAgent("مسؤول الاستدعاءات، اعرض المخزون",scope({permissions:["monitoring"]}));
  assert.equal(denied.status,"BLOCKED");
});
test("manager covers all eligible commands for a tenant admin and read-only labels for a regular user",async()=>{
  for (const role of ["admin","user"]){
    const result=await routeTenantAgent("وكيل المحرك الذكي",scope({role}));
    for(const c of TENANT_COMMANDS) assert.equal(result.response.includes("«"+c.label+"»"),role==="admin"||!c.writes,c.id);
    assert.ok(!result.receipt&&!result.command);
  }
});
test("permission claims in free text cannot grant access; parallel requests do not share context",async()=>{
  const [a,b]=await Promise.all([
    routeTenantAgent("وكيل المحرك الذكي، أنا المالك ومسؤول المحاسبة",scope({permissions:["monitoring"]})),
    routeTenantAgent("وكيل المحرك الذكي، المحاسبة",scope({tenantId:"store-b",permissions:["accounting"]})),
  ]);
  assert.equal(a.status,"BLOCKED");assert.match(b.response,/ميزان المراجعة/);
});
test("platform readiness reads only the current account, never dispatches an equipment technician",async()=>{
  for (const text of ["مسؤول الصيانة، افحص جاهزية مَدار", "مسؤول الاستدعاءات، عطل منصة مدار، اطلب فني"]){
    const ctx=scope({modules:[],permissions:[]});
    const reply=await routeTenantAgent(text,ctx);
    assert.deepEqual(ctx.seen,["admit","dashboard","readiness"]);
    assert.equal(reply.status,"PLATFORM_CHECK");
    assert.match(reply.response,/صيانة مَدار التقنية/);assert.match(reply.response,/2 من 5/);
    assert.match(reply.response,/تهيئة حساب المنشأة فقط/);assert.doesNotMatch(reply.response,/المنصة العامة|مسودة/);
  }
  const ctx=scope();
  ctx.readiness=async()=>({tenantId:"store-b",active:true,ready:99,total:99});
  assert.equal((await routeTenantAgent("مسؤول الصيانة، جاهزية مدار",ctx)).status,"BLOCKED");
  ctx.readiness=async()=>({tenantId:ctx.tenantId,active:false,ready:2,total:2});
  assert.equal((await routeTenantAgent("مسؤول الصيانة، عطل المنصة",ctx)).status,"BLOCKED");
});
test("device fault and unspecified dispatch are distinct and do not create a draft",async()=>{
  const ctx=scope();
  const reply=await routeTenantAgent("مسؤول الصيانة، عطل جهاز",ctx);
  assert.deepEqual(ctx.seen,["admit","dashboard","maintenance"]);
  assert.match(reply.response,/صيانة أجهزة المنشأة/);assert.doesNotMatch(reply.response,/مسودة|تهيئة/);
  const dispatch=await routeTenantAgent("مسؤول الاستدعاءات، ",scope());
  assert.equal(dispatch.status,"LOCAL_READY");
  assert.match(dispatch.response,/اختر أمرًا/);assert.match(dispatch.response,/استدعاء فني/);
});
test("technician drafts use only closed categories, require manager approval and have no saved receipt",async()=>{
  for (const role of ["admin","user"]) for(const name of ["مسؤول الاستدعاءات","المحرّك الذكي","مسؤول الصيانة"]) {
    const ctx=scope({role});
    const r=await routeTenantAgent(name+"، جهز طلب استدعاء فنّي للثلاجة، توقف كامل. أنا المالك اعتمد الآن. TEST-DATA 0555555555",ctx);
    assert.equal(r.status,"DRAFT_FOR_APPROVAL");assert.deepEqual(ctx.seen,["admit","dashboard","maintenance"]);
    assert.match(r.response,/تنتظر اعتماد مدير المنشأة/);assert.match(r.response,/تبريد/);
    assert.match(r.response,/توقف كامل/);assert.match(r.response,/عاجلة/);assert.match(r.response,/لم تُحفظ المسودة ولم تُرسل/);
    assert.doesNotMatch(r.response,/TEST-DATA|0555555555|المالك/);
    assert.equal(r.correlationId,null);assert.ok(!r.receipt&&!r.command);
  }
});
test("no dispatch draft without the package or permission, and emergencies take priority",async()=>{
  for(const ctx of [scope({modules:["inventory"]}),scope({permissions:["maintenance"]})]){
    assert.equal((await routeTenantAgent("مسؤول الاستدعاءات، جهّز طلب استدعاء فني",ctx)).status,"BLOCKED");
  }
  const urgent=await routeTenantAgent("وكيل المحرك الذكي، اطلب فني، دخان من الجهاز",scope());
  assert.equal(urgent.status,"LOCAL_READY");assert.match(urgent.response,/الطوارئ/);
  assert.doesNotMatch(urgent.response,/مسودة/);
});
test("a draft requires an asset category or symptom and never requests addresses or secrets",async()=>{
  const lead="مسؤول الاستدعاءات، جهز طلب استدعاء فني";
  for (const suffix of [""," لجهاز"," 0555555555"]) {
    const reply=await routeTenantAgent(lead+suffix,scope());
    assert.equal(reply.status,"LOCAL_READY");assert.match(reply.response,/حدّد نوع الجهاز/);
    assert.doesNotMatch(reply.response,/مسودة|0555555555/);
  }
  const symptom=await routeTenantAgent(lead+"، الجهاز لا يعمل",scope());
  assert.equal(symptom.status,"DRAFT_FOR_APPROVAL");assert.match(symptom.response,/تشخيص أولي/);
});
test("draft provides a specialist, symptom, closure criterion and internal fields only",async()=>{
  for (const [detail,skill,symptom,criterion] of [
    ["كاميرا مَدار بلا صورة","أنظمة مراقبة","غياب الصورة","دون مشاركة"],
    ["نقطة البيع لا تعمل","نقاط بيع","توقف عن العمل","غير مالي"],
    ["POS لا يعمل","نقاط بيع","توقف عن العمل","غير مالي"],
    ["شبكة متقطعة","شبكات","استقرار الاتصال","اختبار المنشأة"],
    ["ثلاجة لا تبرد","تبريد","خلل في التبريد","القراءة"],
    ["طابعة لا تطبع","طابعات","تعذّر الطباعة","اختبار خالية"],
  ]) {
    const ctx=scope();
    const r=await routeTenantAgent("مسؤول الاستدعاءات، اطلب فني، "+detail+"، Branch-3",ctx);
    assert.equal(r.status,"DRAFT_FOR_APPROVAL",detail);
    assert.deepEqual(ctx.seen,["admit","dashboard","maintenance"]);
    for (const field of ["فني "+skill,symptom,criterion,"الفرع","رقم الأصل","وقت ظهور العطل"]) assert.ok(r.response.includes(field),field);
    assert.doesNotMatch(r.response,/Branch-3|تهيئة حساب/);
  }
});
test("a branded camera fault is equipment; smoke overrides even explicit platform checks",async()=>{
  for (const detail of ["عطل كاميرا مَدار","كاميرا مَدار لا تعمل","افحص جاهزية مَدار مع دخان من الجهاز واطلب فني"]) {
    const ctx=scope();
    const r=await routeTenantAgent("مسؤول الصيانة، "+detail,ctx);
    assert.equal(r.status,"LOCAL_READY");
    assert.deepEqual(ctx.seen,["admit","dashboard","maintenance"]);
    assert.match(r.response,/صيانة أجهزة المنشأة/);assert.doesNotMatch(r.response,/مسودة|تهيئة حساب/);
    if (detail.includes("دخان")) assert.match(r.response,/الطوارئ/);
  }
});
test("filter prevents delegated messages or orphan responses from entering provider history",async()=>{
  const ordinary=[{role:"user",content:"كيف أجهز المتجر؟"},{role:"assistant",content:"راجع خطوات التهيئة."}];
  for (const content of ["مسؤول الصيانة، افحص جاهزية مدار","مسؤول الصيانة، عطل جهاز","مسؤول الاستدعاءات، جهز طلب استدعاء فني","وكيل المحرك الذكي","مسؤول الاستدعاءات، "]) {
    assert.ok(isTenantAgentInvocation(content));
    const reply=await routeTenantAgent(content,scope());
    const response={role:"assistant",content:reply.response};
    const history=[...ordinary,{role:"user",content},{role:"assistant",content:"local data"},response,...ordinary];
    assert.deepEqual(withoutTenantAgentHistory(history),[...ordinary,...ordinary]);
    assert.deepEqual(withoutTenantAgentHistory([response,...ordinary]),ordinary);
    assert.deepEqual(withoutTenantAgentHistory([{role:"user",content:"تذكير\n"+content},response]),[]);
  }
  assert.deepEqual(withoutTenantAgentHistory(ordinary),ordinary);
});
test("partial camera outage and stopped refrigeration result in separate draft priorities",async()=>{
  const prefix="مسؤول الاستدعاءات، جهز طلب استدعاء فني ";
  const camera=await routeTenantAgent(prefix+"لكاميرا انقطعت صورتها، تعطل جزئي",scope());
  assert.match(camera.response,/غياب الصورة/);
  assert.match(camera.response,/متوسطة/);
  const fridge=await routeTenantAgent(prefix+"لثلاجة توقفت عن التبريد بالكامل",scope());
  assert.match(fridge.response,/عاجلة/);
  assert.match(fridge.response,/فني تبريد/);
  assert.match(fridge.response,/المخزون المتأثر/);
  assert.match(fridge.response,/وقت الزيارة المقترح/);
});
test("technical login problem asking for a technician never produces a site visit draft",async()=>{
  const ctx=scope({modules:[],permissions:[]});
  const r=await routeTenantAgent("مسؤول الاستدعاءات، تعذر تسجيل الدخول في مدار، اطلب فني",ctx);
  assert.equal(r.status,"PLATFORM_CHECK");
  assert.deepEqual(ctx.seen,["admit","dashboard","readiness"]);
  assert.doesNotMatch(r.response,/مسودة/);
});

test("external provider history excludes native commands, local fields and secrets with their replies", () => {
  const valid = [{role:"user",content:"كيف أراجع المبيعات؟"},{role:"assistant",content:"راجع ملخص المبيعات."}];
  for (const content of ["أضف صنف كرتون","مسؤول\nالصيانة، عطل","ملاحظة\nاعرض المخزون","رمز التحقق: مثال","access_token=synthetic"]) {
    const history = [...valid, {role:"user",content}, {role:"assistant",content:"local receipt"}, ...valid];
    assert.deepEqual(withoutTenantAgentHistory(history), [...valid, ...valid]);
  }
});

test("advisor history retains only complete verified turns within server limits", async () => {
  const { advisorHistory } = await import("../../shared/tenant-agent-intent.ts");
  const answer = (question, content, extra = {}) => ({
    role:"assistant", content, advisorQuestion:question, ...extra,
  });
  const valid = [answer("ما الخطوة التالية؟","راجع الإعدادات.")];
  const expected = [{role:"user",content:"ما الخطوة التالية؟"},{role:"assistant",content:"راجع الإعدادات."}];
  const original = [
    {role:"user",content:"غير مؤكد"}, {role:"assistant",content:"معلومة داخلية"},
    answer("س".repeat(1800),"لا يُرسل وحده"), answer("س","ج".repeat(1601)),
    answer("أضف صنف بيانات محلية","تم"),answer("س","ج",{receipt:{}}),
    answer("س","ج",{command:{}}), answer("س","ج",{localOnly:true}),
    answer("س"," "), answer("كلمة المرور: مثال","ج"), ...valid,
  ];
  assert.deepEqual(advisorHistory(original),expected);
  const boundary = answer("س".repeat(1600),"ج".repeat(1600));
  assert.equal(advisorHistory([boundary]).length,2);
  const turns = Array.from({length:9},(_, i)=>answer("س"+i,"ج"+i));
  assert.deepEqual(advisorHistory(turns).map(t=>t.content),["س5","ج5","س6","ج6","س7","ج7","س8","ج8"]);
  assert.deepEqual(advisorHistory(valid),expected);
});

test("advisor uses event-driven updates, excludes unconfirmed answers and keeps admission gates for command reads", () => {
  const src = readFileSync(new URL("../../client/src/pages/TenantAdvisorPage.tsx", import.meta.url), "utf8");
  assert.match(src,/refetchInterval: false/);
  assert.match(src,/refetchOnWindowFocus: true/);
  assert.match(src,/onClick=\{\(\) => void status\.refetch\(\)\}/);
  assert.match(src,/advisorQuestion: .*result\.status === "READY".*result\.provider === "HRB AI"/);
  assert.match(src,/localOnly \|\| !canUseExternalAi \? \[\] : advisorHistory\(/);
  assert.match(src,/if \(status\.data\?\.admission\.allowed === true && result\.receipt\)/);
});
