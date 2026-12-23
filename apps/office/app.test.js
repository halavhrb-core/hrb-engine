import { test } from "node:test";
import assert from "node:assert/strict";
import { plans, summary, brand, createDraftBook, officeServices, invoiceDraft, marketingBrief } from "./app.js";
import { groups, searchServices, services } from "./office-services.mjs";
import { readFileSync } from "node:fs";

test("the Office directory searches Arabic aliases and all services fit the subject field", () => {
  assert.equal(services.length, 132);
  assert.equal(new Set(services.map(s => s.id)).size, services.length);
  assert.ok(services.every(s => s.title.length <= 120 && groups[s.group]));
  assert.ok(searchServices("نَقْل كفالة").some(s => s.id === "labor-transfer"));
  assert.deepEqual(searchServices("خدمة غير مدرجة إطلاقًا"), []);
});

test("different requests and non-service briefs never inherit a draft", () => {
  const draft = createDraftBook();
  const first = draft(plans[0], "labor-transfer");
  assert.equal(first.subject, "نقل خدمات موظف وافد");
  first.subject = "طلب خاص";
  first.note = "ملاحظة";
  first.done.add(2);
  for (const next of [draft(plans[0], "commerce"), draft(plans[0]), draft(plans[1])]) {
    assert.equal(next.note, "");
    assert.notEqual(next.subject, first.subject);
    assert.equal(next.done.size, 0);
  }
  assert.equal(draft(plans[0], "labor-transfer"), first);
  assert.match(summary(plans[0], first).text, /نقل خدمات موظف وافد\nطلب خاص\nملاحظة/);
  assert.throws(() => draft(plans[0], "unknown"));
  assert.throws(() => draft(plans[2], "commerce"));
});

test("each plan produces an independent checklist and a complete Arabic text export", () => {
  for (const plan of plans) {
    const state = { done: new Set(), subject: "عنوان", note: "تفصيل" };
    assert.equal(summary(plan, state).checked, 0);
    assert.equal(new Set(plan.items).size, plan.items.length);
    plan.items.forEach((_, i) => state.done.add(i));
    const { checked, text } = summary(plan, state);
    assert.equal(checked, plan.items.length);
    assert.ok([brand, plan.name, state.note, ...plan.items].every(t => text.includes(t)));
    state.done.delete(0);
    assert.equal(summary(plan, state).checked, checked - 1);
  }
});
test("page is standalone and identifies its parent only in the footer", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.ok(html.includes(brand));
  assert.equal(html.split("إحدى منصات HRB Business Smart House").length, 2);
  assert.ok(html.includes("<footer>إحدى منصات HRB Business Smart House</footer>"));
  assert.doesNotMatch(html, /https?:\/\//);
});
test("Service invoice drafts keep exact halalas and require valid amounts", () => {
  const state = {quantity:"٣", price:"١٠٫٢٩"};
  assert.match(invoiceDraft(state), /30\.87/);
  for (const bad of [{quantity:"0"},{quantity:"3.5"},{price:"4.0001"},{price:"-2"},{price:"NaN"}])
    assert.equal(invoiceDraft({...state,...bad}), null);
});
test("A campaign exports only its four reviewed fields, never another draft", () => {
  const draft = createDraftBook();
  const state = draft(plans[1]);
  assert.equal(marketingBrief(state),null);
  Object.assign(state,{subject:"  أ ",audience:"ب",channel:"ج",note:"د"});
  assert.deepEqual(marketingBrief(state),{campaign:"أ", audience:"ب",channel:"ج",message:"د"});
  assert.equal(marketingBrief(draft(plans[3])), null);
});

test("Office selectors and draft lookup expose only administrative requests", () => {
  const rows = officeServices();
  const draft = createDraftBook();
  for (const id of ["cloud-15","air","hotel","tour","stationery"]) {
    assert.ok(!rows.some(row => row.id === id));
    assert.throws(() => draft(plans[0],id));
  }
  assert.ok(officeServices("تأشيرات").some(row => row.id === "visa-file"));
  assert.equal(officeServices("حاسب سحابي").length,0);
});
