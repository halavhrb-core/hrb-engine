import { test } from "node:test";
import assert from "node:assert/strict";
import { services } from "./office-services.mjs";
import { createDraftBook, destinations, findService, followUp, parseProgress, plans, progressFile, servicePlan, summary } from "./app.js";

const catalog = new Map(services.map(s => [s.id, servicePlan(s.id)]));
for (const [id, plan] of catalog) test("Office assistant journey / " + id, () => {
  const draft = createDraftBook()(plans[0], id);
  draft.subject = "عنوان شخصي 988";
  draft.note = "نص خاص 765";
  assert.ok([plan.name, plan.outcome, plan.next, plan.scope, plan.group, ...plan.items]
    .every(t => typeof t === "string" && t.length && !t.includes("undefined")));
  assert.equal(plan.items.length, 3);
  assert.equal(new Set(plan.items).size, 3);
  assert.match(followUp(plan, draft), /يبقى 3/);
  plan.items.forEach((_,i) => draft.done.add(i));
  assert.equal(followUp(plan, draft), plan.next);
  draft.stage = "waiting";
  assert.match(followUp(plan, draft), /إشعار/);
  const saved = progressFile(plan, draft);
  assert.doesNotMatch(saved, /988|765|subject|note/);
  assert.deepEqual(parseProgress(saved), { service:id, stage:"waiting", done:draft.done });
  const report = summary(plan, draft);
  assert.equal(report.checked, 3);
  assert.ok(report.text.includes(draft.note) && report.text.includes("لا يثبت"));
  const links = destinations(id, draft.note);
  assert.equal(links.length, plan.mode === "guide" ? 3 : 2);
  if (plan.mode === "guide") {
    assert.equal(links[0][0], "فتح " + plan.provider);
    assert.equal(new URL(links[0][1]).origin, new URL(plan.target).origin);
  }
  const domain = plan.provider ? new URL(plan.target).hostname.replace(/^www\./, "") : "gov.sa";
  for (const [,href] of links.slice(-2)) {
    const url = new URL(href);
    assert.equal(url.protocol, "https:");
    assert.ok(["www.bing.com","www.google.com"].includes(url.hostname));
    assert.deepEqual([...url.searchParams], [["q", "site:" + domain + " " + plan.title]]);
  }
});
test("all 15 service groups are covered without adding external endpoints to local tools", () => {
  const plans = [...catalog.values()];
  assert.equal(new Set(plans.map(p => p.group)).size, 15);
  assert.deepEqual(["guide","request","local","interest"].map(mode => plans.filter(p => p.mode === mode).length), [86,39,3,4]);
  assert.ok(plans.every(p => p.mode === "guide" || !p.provider));
});
test("conversational Arabic suggestions do not choose a service automatically", () => {
  for (const [query,id] of [["أبي أحجز اسم تجاري","trade-name"],["كيف أنقل كفالة عامل","labor-transfer"],["اعتراض الضمان","social-status"],
    ["أحتاج توثيق عقد زواج","justice"],["أبغى أجدّد إقامة عامل","iqama-renew"],["نَقْل كفالة","musaned-transfer"]]) {
    assert.ok(findService(query).some(r => r.id === id), query);
  }
  assert.deepEqual(findService("أحتاج"),[]);
  assert.deepEqual(findService("خدمة غير مدرجة إطلاقًا"),[]);
});
test("unknown IDs, spoofed approvals, personal content and malformed data cannot be restored", () => {
  for (const id of ["","__proto__","constructor","hrb-business","?x=1","https://invalid.example/"]) {
    assert.throws(() => servicePlan(id));
    assert.throws(() => destinations(id));
  }
  const safe = { version:1, service:"commerce", stage:"prepare", checks:[false,true,false] };
  for (const x of [{version:2},{service:"unknown"},{stage:"__proto__"},{stage:"approved"},{stage:"submitted"},{checks:[1,0,0]}, {checks:[false]},{note:"text"},{customer:"abc"},{tenantId:"a"},{url:"invalid"}]) {
    assert.throws(() => parseProgress(JSON.stringify({ ...safe, ...x })));
  }
  for (const s of [null, "{}", "x".repeat(1025), "null", "[]", false]) assert.throws(() => parseProgress(s));
});
