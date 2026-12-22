import { test } from "node:test";
import assert from "node:assert/strict";
import { plans, summary, brand } from "./app.js";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

test("release includes only home checks supported by the real Smart Edge contract", async t => {
  const root = mkdtempSync(join(tmpdir(), "hrb-house-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const cwd = join(root, "apps/smart-house");
  const edge = join(root, "server/smartEdge");
  mkdirSync(cwd, { recursive: true });
  mkdirSync(edge, { recursive: true });
  for (const file of ["package.json", "index.html", "app.js", "styles.css", "build.mjs"]) {
    copyFileSync(new URL(file, import.meta.url), join(cwd, file));
  }
  const contract = readFileSync(new URL("../../server/smartEdge/contracts.ts", import.meta.url), "utf8");
  const build = source => {
    writeFileSync(join(edge, "contracts.ts"), source);
    return spawnSync(process.execPath, ["build.mjs"], { cwd, encoding: "utf8" });
  };
  const result = build(contract);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(readdirSync(join(cwd, "dist")).sort(), ["app.js", "index.html", "styles.css"]);
  const script = join(cwd, "dist/app.js");
  const compiled = await import(pathToFileURL(script));
  const reviews = compiled.plans.filter(p => p.source);
  assert.deepEqual(reviews.map(p => p.source), ["CAMERA_ONVIF", "CAMERA_RTSP", "NVR_EXPORT"]);
  for (const plan of reviews) {
    const output = compiled.summary(plan, { subject: "", note: "", done: new Set([0]) });
    assert.equal(output.checked, 1);
    assert.ok(output.text.includes(plan.items[0]));
  }
  assert.doesNotMatch(readFileSync(script, "utf8"), /POSTGRESQL|GROCERY|createEdgeCredential|fetch\(/);
  assert.equal(build(contract.replace('"CAMERA_RTSP"', '"OTHER"')).status, 0);
  const reduced = await import(pathToFileURL(script).href + "?reduced");
  assert.deepEqual(reduced.plans.filter(p => p.source).map(p => p.source), ["CAMERA_ONVIF", "NVR_EXPORT"]);
  assert.notEqual(build("").status, 0);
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
