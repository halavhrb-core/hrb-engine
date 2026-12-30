import { test } from "node:test";
import assert from "node:assert/strict";
import { services, searchServices } from "./office-services.mjs";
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


const suggestions = query => findService(query).map(s => s.id);

for (const [id, phrases] of [
  ["trade-name", ["ابي احجز اسم تجاري جديد", "معاملة حجز الاسم التجاري", "وِدِّي أحجز اسم تجاري جديد"]],
  ["work-permit", ["أبي أجدّد رخصة العمل", "تجديد رخصة عمل عامل", "ودي أجدد رخصة العمل حق العامل",
    "وشلون أطلع رخصة العمل للموظف؟", "أحتاج أصدر رخصة عمل"]],
  ["iqama-renew", ["أبي أجدد إقامة عاملي", "أبغى أجدد الإقامة لعاملي", "أبي أجدد الإقامة حقت عاملي"]],
  ["social-status", ["أحتاج أرفع اعتراض على الضمان المطور", "أبي أعترض على أهلية الضمان"]],
  ["citizen-status", ["أحتاج أرفع اعتراض على حساب المواطن", "أبي أعترض على أهلية حساب المواطن"]],
  ["justice", ["أبغى أستعلم عن عقد زواج", "كيف أستفسر عن عقد الزواج في ناجز"]],
  ["nafath", ["نفاذ ما يفتح معي", "نفاذ ما يشتغل", "ما يدخلني النفاذ الوطني"]]
]) {
  test("Conversational search returns directory rows only / " + id, () => {
    for (const phrase of phrases) {
      assert.deepEqual(suggestions(phrase), [id], phrase);
      assert.equal(findService(phrase)[0], services.find(s => s.id === id));
    }
  });
}

test("Direct matches retain all catalogue rows and order", () => {
  for (const s of services) {
    for (const query of [s.title, s.aliases].filter(Boolean)) {
      assert.deepEqual(findService(query), searchServices(query), query);
    }
  }
  assert.deepEqual(findService(""), services);
  assert.deepEqual(suggestions("أبي شهاده ميلاد"), ["birth-legacy", "birth-new", "birth-check"]);
  assert.deepEqual(suggestions("نقل كفالة عامل"), ["labor-transfer", "musaned-transfer"]);
});

test("Avoid substituting adjacent services or dropping unsupported qualifiers", () => {
  for (const query of ["أبي أغير اسم المؤسسة", "أبي أعدّل الاسم التجاري", "أحتاج كشف حساب بنكي",
    "أبي أعترض على مخالفة مرورية", "أبي أحجز موعد في مكتب العمل", "أبي أجدد رخصة سيارة",
    "أبي أجدد رخصة العمل وأغير الاسم", "لا أبي أجدد رخصة العمل", "ما أبي أجدد رخصة العمل",
    "نفاذ ما يفتح معي حساب في بنك", "أبي ألغي عقد الزواج", "أحتاج أرفع اعتراض على الضمان المطور بالنيابة",
    "أبي أستعلم عن عقد إيجار", "نفاذ ما يفتح معي 1234", "حجز اسم تجاري جديد لخدمة أخرى", "وشلون ساعدني"]) {
    assert.deepEqual(suggestions(query), [], query);
  }
});
