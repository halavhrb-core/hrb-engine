import { test } from "node:test";
import assert from "node:assert/strict";
import { plans, summary, brand } from "./app.js";
import { readFileSync } from "node:fs";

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
