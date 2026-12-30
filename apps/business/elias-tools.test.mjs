import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = name => readFileSync(new URL("../../client/src/components/" + name + ".tsx", import.meta.url), "utf8");
const chat = read("OwnerN8nChat");
const actions = read("EliasActions");
const block = (source, start, end) => {
  const pos = source.indexOf(start);
  const stop = source.indexOf(end, pos + start.length);
  assert.ok(pos >= 0 && stop > pos, "Missing section " + start);
  return source.slice(pos, stop);
};

test("the signed-in owner sees the skills, audit and provider shortcuts alongside operations", () => {
  assert.match(chat, /const showTools = !!configuration && !denied/);
  assert.match(chat, /showTools && \(\s*<nav aria-label="أدوات إلياس"/);
  for (const key of ["skills", "audit", "plugins", "ops"]) {
    assert.ok(actions.includes('id: "' + key + '"'));
    assert.ok(chat.includes('"' + key + '"'));
  }
  assert.match(actions, /panel === "ops" && <EliasOperations onDenied=\{onDenied\} \/>/);
  assert.doesNotMatch(actions, /approveAndDispatch|dispatchReadOnly|\.mutate\(|postMessage\(/);
});

test("each skill is linked by ID and preparing a question preserves an existing draft", () => {
  const match = block(actions, "const skills =", "const selectedMission =");
  assert.match(match, /agent\.id === item\.agentId/);
  assert.match(match, /if \(!specialist\) return \[\]/);
  const skill = block(actions, '{panel === "skills"', '{panel === "agents"');
  assert.match(skill, /onSelect\(specialist\.id,/);
  assert.match(skill, /setMission\(item\.id\); show\("audit"\)/);
  const choose = block(chat, "function chooseAgent", "function insert");
  assert.match(choose, /previous\.trim\(\) \? previous : suggestion/);
  assert.match(choose, /tools\?\.agents\.some\(item => item\.id === id\)/);
  assert.doesNotMatch(skill + choose, /checkMission\(|\.ask\(|\.audit\(|\bsend\(|submit\(|postMessage\(/);
});

test("operations remain in the dialog and other provider destinations are fixed first-party paths", () => {
  assert.match(actions, /item\.provider === "EliasOps"/);
  assert.match(actions, /item\.provider !== "EliasOps"/);
  assert.match(actions, /<details[^>]*>\s*<summary[^>]*>\s*المكونات الأخرى/);
  const routes = block(actions, "function settingsFor", "export function ownerAccessLost");
  assert.match(routes, /canConfigureAI &&/);
  assert.match(routes, /\? "\/settings\/ai-providers" : "\/admin\/integrations"/);
  assert.doesNotMatch(routes, /https?:|return provider/);
  assert.match(actions, /href=\{settingsFor\(item\.provider, !!tools\?\.canConfigureAI\)\}/);
  assert.match(actions, /onClick=\{\(\) => show\("ops"\)\}/);
});

test("external checks never submit chat drafts and maintenance has a separate review", () => {
  const ops = read("EliasOperations");
  assert.match(ops, /runElias\.useMutation\(\{ retry: false \}\)/);
  assert.match(ops, /call\.mutateAsync\(\{ action, confirmed: true \}\)/);
  assert.match(ops, /if \(lock\.current \|\| denied\) return;/);
  assert.match(ops, /onClick=\{\(\) => setConfirm\(true\)\}/);
  assert.match(ops, /confirm \? \([\s\S]*?run\("maintenance"\)[\s\S]*?تأكيد الفحص والتسجيل/);
  assert.match(ops, /result\.action !== action/);
  assert.doesNotMatch(ops, /chatInput|\.draft|localStorage|sessionStorage|\.submit\(|setInterval|fetch\(/);
  const page = readFileSync(new URL("../../client/src/pages/admin/AgentConsole.tsx", import.meta.url), "utf8");
  assert.match(page, /EliasOperationsProvider key=\{user.id\}/);
  assert.match(page, /agentId: mission.agentId, name: mission.title/);
  assert.match(page, /user.tenantId !== "platform" && result/);
});

test("the touch review starts disabled, cancels its guard on close and describes the pending action", () => {
  const ops = read("EliasOperations");
  const review = block(ops, "const [canConfirm", "if (!ops || ops.denied)");
  assert.match(review, /useState\(false\)/);
  assert.match(review, /if \(!confirm\) \{\s*setCanConfirm\(false\)/);
  assert.match(review, /review\.current\?\.focus\(\)/);
  assert.match(review, /window\.setTimeout\(\(\) => setCanConfirm\(true\), 650\)/);
  assert.match(review, /return \(\) => window\.clearTimeout\(timer\)/);
  assert.match(ops, /aria-describedby="elias-review-notice"/);
  assert.match(ops, /id="elias-review-notice"/);
  assert.match(ops, /disabled=\{!canConfirm\} onClick=\{\(\) => \{ setConfirm\(false\); void run\("maintenance"\);/);
});

test("back keeps the skill search and dismissing the sheet restores the keyboard target", () => {
  assert.match(actions, /\[\.\.\.history, \{ panel, filter \}\]/);
  assert.match(actions, /setFilter\(back \? previous\[previous\.length - 1\]\?\.filter/);
  assert.match(chat, /focusAfterPanel\.current = trigger/);
  assert.match(chat, /if \(target\?\.isConnected\) target\.focus\(\)/);
  assert.match(chat, /if \(panel\) focusAfterPanel\.current = input\.current/);
});

test("the owner explicitly requests a read-only connection report and can recover a prior receipt", () => {
  const ops = read("EliasOperations");
  assert.equal(ops.match(/run\("connections"\)/g)?.length, 1);
  assert.match(ops, /onClick=\{\(\) => void run\("connections"\)\}>فحص الربط/);
  assert.match(ops, /receipt\.action === "connections" &&/);
  for (const field of ["previous","phone","email","google","microsoft","service","update","buildList","probe"]) {
    assert.ok(ops.includes("receipt.connections." + field));
  }
  assert.match(ops, /لم يبدأ بناء أو نشر/);
  assert.match(actions, /onClick=\{\(\) => show\("ops"\)\}>\s*<Play aria-hidden size=\{16\} \/>فتح فحص الربط والنشر/);
  assert.doesNotMatch(ops, /href=\{|localStorage|sessionStorage|grantPermission|\.approveAndDispatch/);
});

test("repository access is evidence only and external destinations are fixed and isolated", () => {
  const ops = read("EliasOperations");
  assert.match(ops, /receipt\.connections\.github === "PUSH_VISIBLE"/);
  assert.match(ops, /يقرأ إلياس حالة المستودع فقط/);
  assert.match(ops, /receipt\.officeSha && <a/);
  const links = [...ops.matchAll(/<a href="(https:[^"]+)"[^>]+>/g)];
  assert.deepEqual(links.map(m => m[1]), [
    "https://github.com/halavhrb-core/hrb-engine/tree/hrb-phase3-orchestration",
    "https://office.hrb.it.com/",
  ]);
  for (const [tag] of links) {
    assert.match(tag, /rel="noopener noreferrer"/);
    assert.match(tag, /referrerPolicy="no-referrer"/);
  }
});
