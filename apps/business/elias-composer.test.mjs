import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = name => readFileSync(new URL("../../client/src/" + name + ".tsx", import.meta.url), "utf8");
const chat = read("components/OwnerN8nChat");
const actions = read("components/EliasActions");
const attachment = read("components/EliasAttachment");
const voice = read("components/EliasDictation");
const owner = read("pages/admin/AgentConsole");

test("RTL composer places permissions above the input and + at the right edge", () => {
  assert.match(chat, /aria-label="المكوّنات والربط"[\s\S]*?<textarea[\s\S]*?dir="rtl"[\s\S]*?aria-label="إضافة"[\s\S]*?aria-label="التحدث"[\s\S]*?aria-label="إرسال"/);
  for (const title of ["الكاميرا","الصور","الملفات","المكوّنات والربط","الوكيل المخصص","فحص المهمة"])
    assert.ok(actions.includes(title));
  assert.match(actions, /capture=\{id === "camera" \? "environment" : undefined\}/);
  assert.match(actions, /dialog\.showModal\(\)/);
});

test("review media locally and insert only explicitly selected text", () => {
  assert.match(attachment, /URL\.revokeObjectURL\(src\)/);
  assert.match(attachment, /job\.destroy\(\)/);
  assert.match(attachment, /isEvalSupported: false/);
  assert.match(attachment, /onClick=\{\(\) => onInsert\(value\)\}/);
  assert.match(voice, /session\.lang = "ar-SA"/);
  assert.match(voice, /session\?\.abort\(\)/);
  assert.match(voice, /onClick=\{\(\) => onInsert\(text\.trim\(\)\)\}/);
  for (const code of [actions, attachment, voice]) {
    assert.doesNotMatch(code, /fetch\(|postMessage\(|localStorage|sessionStorage|dangerouslySetInnerHTML|FormData|sendBeacon/);
  }
});

test("the owner chooses a single destination and unavailable agents never fall back to external chat", () => {
  assert.match(chat, /selected \? 2000 : 8000/);
  assert.match(chat, /selected \? !!agent : ready && connected/);
  assert.match(chat, /if \(!selected\) return send\(false\);[\s\S]*?if \(!agent \|\| !tools\) return;[\s\S]*?tools\.ask\(selected, question\)/);
  assert.match(owner, /chatAgents\.find\(item => item\.id === id\)/);
  assert.match(owner, /reply\.agent_id !== id/);
  assert.match(owner, /chatMissions\.find\(item => item\.id === id\)/);
  assert.match(owner, /check\.missionId !== id/);
  assert.match(owner, /ownerExecution\.capabilities\.useQuery\(undefined, \{\s*enabled: false/);
  assert.doesNotMatch(actions, /grantPermission|executeTask|testConnection\.mutate/);
  assert.match(actions, /code === "UNAUTHORIZED" \|\| code === "FORBIDDEN"/);
  assert.match(chat, /function deny\(\)[\s\S]*?setTurns\(\[\]\);[\s\S]*?setDraft\(""\);/);
});
