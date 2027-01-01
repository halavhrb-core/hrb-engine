import { agentSourceSummary } from "../../client/src/pages/admin/agentSourceSummary.ts";
import { readMissionReceipts } from "../../client/src/pages/admin/missionReceipt.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = extension => readFileSync(new URL("../../client/src/pages/admin/AgentConsole." + extension, import.meta.url), "utf8");
const page = read("tsx");
const styles = read("css");

test("the dark console supplies its own card, input and badge foregrounds", () => {
  assert.match(page, /import "\.\/AgentConsole\.css"/);
  assert.match(styles, /\.owner-agent-console \.owner-specialists\s*\{[^}]*--foreground: #f8fafc;[^}]*--card-foreground: #f8fafc;/);
  assert.match(styles, /\[data-slot="badge"\]\s*\{[^}]*max-width: 100%;[^}]*white-space: normal;/);
  assert.match(page, /aria-pressed=\{selectedMissionId === mission.id\}/);
  assert.match(page, /aria-pressed=\{selected\}/);
});

test("both card lists respect the Business scope and a file audit never verifies an engine", () => {
  for (const id of ["mission.agentId", "agent.id"]) assert.ok(page.includes("businessAgent(" + id + ")"));
  assert.match(page, /selectedMission.modelBinding === "UNVERIFIED"/);
  assert.match(page, /receipts\.get\(mission\.id\)/);
  assert.match(page, /اكتمل فحص المصدر فقط/);
  assert.doesNotMatch(page, /المحرك: غير مختبر|modelBinding === "VERIFIED"/);
});

test("provider checks require a separate owner choice and cannot auto-run on page load", () => {
  assert.match(page, /href="\/settings\/ai-providers" target="_blank" rel="noopener noreferrer"/);
  assert.match(page, /user.tenantId === "platform"/);
  assert.doesNotMatch(page, /\/api\/auth\/owner\/ai\/test|testConnection\.mutate/);
});

test("task records and agent metadata identify matches, not execution or a model reply", () => {
  const record = {status:"ANSWERABLE", answer:'"objective": "untrusted excerpt"', evidence:[
    {source_path:"docs/operations/TASK_LEDGER.json"}, {source_path:"config/source-bound-agents.json"},
  ]};
  const summary = agentSourceSummary(record);
  assert.equal(summary.count,2);
  assert.match(summary.title,/سجل المهام ودليل المختصين/);
  assert.match(summary.next,/لا يثبت التنفيذ/);
  assert.doesNotMatch(JSON.stringify(summary),/untrusted|objective/);
  assert.equal(agentSourceSummary({status:"ANSWERABLE",pg_evidence:[{}]}).count,1);
  assert.equal(agentSourceSummary({status:"ANSWERABLE",evidence:[]}).count,0);
});

test("source refusals distinguish protected credentials, scope, policy and missing evidence", () => {
  const refuse = answer => agentSourceSummary({status:"REFUSED_NO_VERIFIED_SOURCE",answer});
  assert.match(refuse("مفاتيح وصول").title,/محمية/);
  assert.match(refuse("وكيل سياق المنشأة").title,/المنشأة/);
  assert.match(refuse("غير متاح").title,/لم نجد/);
  assert.match(agentSourceSummary({status:"AGENT_NOT_FOUND"}).title,/المختص/);
  assert.match(agentSourceSummary({status:"GOVERNANCE_ERROR"}).title,/سياسة/);
  assert.equal(agentSourceSummary({status:"UNKNOWN",evidence:[{}]}).count,0);
});

test("raw answers and both evidence types are folded away, no implicit execution draft", () => {
  const details = page.slice(page.indexOf("المقتطفات والمراجع"),page.lastIndexOf("</details>"));
  assert.ok(details.includes("{result.answer}") && details.includes("result.pg_evidence") && details.includes("item.sha256"));
  assert.match(details, /overflow-wrap:anywhere/);
  assert.doesNotMatch(page, /prefillTask|setLastSubmittedTask|dangerouslySetInnerHTML/);
});

const catalog = [
  {id:"homepage",agentId:"homepage",sourcePaths:["a.css"]},
  {id:"accounting",agentId:"accounting",sourcePaths:["b.ts"]},
];
function receipt(i) {
  return { missionId: catalog[i].id, agentId: catalog[i].agentId,
    runId: "01234567-1234-4456-8abc-1234567890a" + i, checkedAt: "2026-12-30T12:10:00Z",
    executionMode: "SOURCE_AUDIT_ONLY", modelBinding: "UNVERIFIED", scheduling: "NOT_STARTED",
    externalCalls: 0, businessWrites: 0, status: i ? "BLOCKED_MISSING_SOURCE" : "SOURCE_AUDITED",
    evidence: [{path:catalog[i].sourcePaths[0],status:i?"MISSING":"PRESENT",bytes:i?0:7,sha256:i?null:"0".repeat(64)}],
  };
}
test("single and batch receipts indicate exact coverage without storing raw records", () => {
  const single = readMissionReceipts({...receipt(0),task:"do not keep"}, [catalog[0]], false);
  assert.deepEqual(single.get("homepage"),{files:1,missing:[],checkedAt:receipt(0).checkedAt,runId:receipt(0).runId});
  const all = readMissionReceipts({scope:"business",receipts:[receipt(1),receipt(0)]},catalog,true);
  assert.equal(all.size,2);
  assert.deepEqual(all.get("accounting").missing,["b.ts"]);
});
test("partial, duplicated, cross-scope and inconsistent receipts never count", () => {
  for (const rows of [[],[receipt(0)],[receipt(0),receipt(0)],[receipt(0),{...receipt(1),runId:receipt(0).runId}]]) {
    assert.equal(readMissionReceipts({scope:"business",receipts:rows},catalog,true),null);
  }
  assert.equal(readMissionReceipts({scope:"office",receipts:[receipt(0),receipt(1)]},catalog,true),null);
  for (const change of [{runId:"test"},{checkedAt:""},{agentId:"other"},{status:"BLOCKED_MISSING_SOURCE"},
      {evidence:[]},{externalCalls:1},{modelBinding:"VERIFIED"},{businessWrites:1},
      {evidence:[{...receipt(0).evidence[0],path:"other.ts"}]},{evidence:[{...receipt(0).evidence[0],sha256:null}]}]) {
    assert.equal(readMissionReceipts({...receipt(0),...change},[catalog[0]],false),null);
  }
});
test("control-only receipt is gated and all audits require an explicit click",()=>{
  const control=readFileSync(new URL("../../client/src/components/OwnerCoordinatorStatus.tsx",import.meta.url),"utf8");
  assert.match(page,/coordinatorAvailable === true && <OwnerCoordinatorStatus/);
  assert.match(control,/enabled:false/);
  assert.match(control,/onClick=.*query\.refetch/);
  assert.match(page,/onClick=\{\(\) => void audit\(\)\}/);
  assert.match(page,/onClick=\{\(\) => void audit\(selectedMission\)\}/);
  assert.doesNotMatch(control+page,/setInterval|refetchInterval|localStorage|sessionStorage/);
});
