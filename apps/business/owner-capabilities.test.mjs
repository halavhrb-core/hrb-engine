import assert from "node:assert/strict";
import { test } from "node:test";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { answerFromPrivateSources, routePrivateAgent } from "../../server/_core/sourceBoundAgents.ts";

const ask = "اشرح الأدوات التي تنقصك للحصول على كامل الصلاحيات والقدره داخل المنصه";
const path = "config/source-bound-agents.json";
const bytes = fs.readFileSync(path);
const registry = JSON.parse(bytes);
const rules = JSON.parse(fs.readFileSync("config/source-governance.json"));

test("a question about capabilities reaches Elias without a partial accounting match", () => {
  for (const question of [ask, "إلياس، ما هي صلاحياتك؟", "ما الأدوات التي تنقصك؟", "وش ينقصك من صلاحيات؟", "اشرح صلاحياتك داخل المنصة"]) {
    assert.equal(routePrivateAgent(question).id, "coordinator");
    const result = answerFromPrivateSources(question);
    assert.equal(result.status, "ANSWERABLE");
    assert.equal(result.agent_id, "coordinator");
    assert.equal(result.evidence.length, 1);
    const [source] = result.evidence;
    assert.equal(source.source_id, "mission-source-32");
    assert.equal(source.source_path, path);
    assert.equal(source.sha256, createHash("sha256").update(bytes).digest("hex"));
    assert.equal(source.gates.length, 5);
    assert.ok(source.gates.every(gate => gate.status === "PASS"));
    assert.deepEqual(source.excerpts, registry.owner_capabilities_ar);
    assert.equal(result.answer, source.excerpts.join("\n"));
    assert.match(result.answer,/GitHub/);
    assert.match(result.answer,/n8n/);
    assert.match(result.answer,/غير متحقق/);
    assert.doesNotMatch(result.answer,/[{}]|ANSWERABLE|private_owner_only/);
    assert.deepEqual(result.restrictions, {external_web:"DENY",external_knowledge:"DENY",model_synthesis:"NOT_USED"});
  }
});

test("the guide neither grants powers nor replaces explicit or domain-specific choices", () => {
  assert.equal(answerFromPrivateSources(ask,"coordinator").status,"ANSWERABLE");
  assert.equal(answerFromPrivateSources(ask,"tenant-context").status,"REFUSED_NO_VERIFIED_SOURCE");
  assert.equal(answerFromPrivateSources(ask,"accounting").agent_id,"accounting");
  assert.equal(routePrivateAgent("فحص الموصلات").id,"integrations");
  assert.equal(routePrivateAgent("أريد مراجعة فروقات الفواتير").id,"inventory");
  for(const question of [ask+" وكلمة المرور", "إلياس، اشرح صلاحياتك api key"]) {
    const result=answerFromPrivateSources(question);
    assert.equal(result.status,"REFUSED_NO_VERIFIED_SOURCE");
    assert.deepEqual(result.evidence,[]);
  }
  for(const message of ["امنحني كامل الصلاحيات", "اشرح صلاحيات الموظفين", "ما أدوات المخزون؟", "اشرح صلاحياتك ثم انشر التطبيق"]) {
    const result = answerFromPrivateSources(message,"coordinator");
    assert.notEqual(result.answer, registry.owner_capabilities_ar.join("\n"));
  }
});

test("a missing, expired or incompatible guide never falls back to unrelated evidence", t => {
  const original = fs.readFileSync;
  let policy = rules;
  let active = registry;
  t.mock.method(fs,"readFileSync",function(file, ...args) {
    if (String(file).endsWith("config/source-governance.json")) return JSON.stringify(policy);
    if (String(file).endsWith(path)) return JSON.stringify(active);
    return original.call(fs,file,...args);
  });
  function refused() {
    const result=answerFromPrivateSources(ask);
    assert.equal(result.status,"REFUSED_NO_VERIFIED_SOURCE");
    assert.deepEqual(result.evidence,[]);
  }
  for(const override of [{expires_at:"2000-01-01"}, {tags:["history"]}, {path:"AGENTS.md"}, {type:"UNKNOWN"}]) {
    policy = {...rules,canonical_sources:rules.canonical_sources.map(source =>
      source.id==="mission-source-32" ? {...source,...override} : source)};
    refused();
  }
  policy=rules;
  active={...registry,owner_capabilities_ar:undefined};
  refused();
  active={...registry,owner_capabilities_ar:["وجهة", "أخرى", "غير", "مناسبة"]};
  refused();
  active={...registry,zones:{...registry.zones,control:{...registry.zones.control,tenant_access:"ALLOW"}}};
  refused();
});

test("the owner's answer is visible outside the collapsed technical details", async () => {
  const {agentSourceSummary} = await import("../../client/src/pages/admin/agentSourceSummary.ts");
  const result=answerFromPrivateSources(ask);
  assert.equal(agentSourceSummary(result).next,registry.owner_capabilities_ar.join("\n"));
  assert.notEqual(agentSourceSummary({...result,answer:"other"}).next,"other");
});
