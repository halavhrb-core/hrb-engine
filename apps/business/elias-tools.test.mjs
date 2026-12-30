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
