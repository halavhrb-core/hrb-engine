import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as crypto from "node:crypto";
import { runInNewContext } from "node:vm";
import { planDelegation, commitPlan } from "./policy.mjs";
import { draftWorkflow } from "./workflow.mjs";

const pair = crypto.generateKeyPairSync("ed25519");
const pin = pair.publicKey.export({ type: "spki", format: "pem" });
const requestId = crypto.randomUUID();
const leaseId = crypto.randomUUID();
const now = Date.now();
const base = {
  purpose: "madar.elias.plan.v1", scope: "business", principal: "active-platform-owner",
  coordinator: "coordinator", requestId, operation: "quality.review",
  artifactSha256: "a".repeat(64), issuedAt: now, expiresAt: now + 60000,
  availableAgents: ["quality-review", "platform-maintenance", "integrations", "ai-automation"],
  noProgress: 0, approvalId: null, lease: { id: leaseId, state: "RESERVED" },
};
function sign(overrides = {}) {
  const signed = JSON.stringify({ ...base, ...overrides });
  return { signed, signature: crypto.sign(null, Buffer.from(signed), pair.privateKey).toString("base64url") };
}
const plan = args => planDelegation(sign(args), pin, crypto, now);
const runCode = (workflow, items) => runInNewContext(
  "(function(){" + workflow.nodes[1].parameters.jsCode + "})()",
  { Buffer, require: name => { assert.equal(name, "crypto"); return crypto; },
    $input: { all: () => items.map(json => ({ json })) } }, { timeout: 1000 })[0].json;

test("export matches the policy, is inactive, internal only and unconfigured", () => {
  const draft = JSON.parse(readFileSync(new URL("./madar-elias.draft.json", import.meta.url)));
  assert.deepEqual(draft, draftWorkflow());
  assert.equal(draft.active, false);
  assert.equal(draft.settings.callerPolicy, "workflowsFromSameOwner");
  assert.deepEqual(draft.nodes.map(n => n.type), ["n8n-nodes-base.executeWorkflowTrigger", "n8n-nodes-base.code"]);
  assert.equal(runCode(draft, [sign()]).status, "BLOCKED_UNCONFIGURED");
});

test("rejects forged, stale or oversized claims without echoing bodies", () => {
  const valid = sign();
  for (const input of [null, {}, { ...valid, signed: valid.signed + " " },
    { ...valid, signature: "x".repeat(86) }, { ...valid, approved: true },
    { ...valid, signed: "X".repeat(2050) }, sign({ expiresAt: now }),
    sign({ issuedAt: now + 1 }), sign({ expiresAt: now + 60001 })]) {
    const result = planDelegation(input, pin, crypto, now);
    assert.deepEqual(result, { policy: base.purpose, status: "DENIED", stage: "DRAFT", executed: false });
  }
});
test("rejects tenant, cross-platform, sender, payload, URL and credential overrides", () => {
  for (const invalid of [{ scope: "office" }, { principal: "subscriber" },
    { coordinator: "integrations" }, { purpose: "other" }, { agentId: "quality-review" },
    { availableAgents: ["showcase-hosting"] }, { availableAgents: ["integrations", "integrations"] },
    { payload: "example" }, { token: "synthetic" }, { requestId: "https://example.invalid" },
    { lease: { ...base.lease, command: "example" } }, { noProgress: -1 }, { approvalId: true }])
    assert.equal(plan(invalid).status, "DENIED");
});
test("signed plans route only to a single available control agent, with parity in n8n code", () => {
  for (const [operation, agentId] of [["gmail.connection.read", "integrations"],
    ["drive.connection.read", "integrations"], ["quality.review", "quality-review"],
    ["build.verify", "platform-maintenance"], ["automation.review", "ai-automation"]]) {
    const result = plan({ operation });
    assert.equal(result.agentId, agentId);
    assert.equal(result.permission, operation);
    assert.equal(result.status, "NEEDS_LEDGER_COMMIT");
    assert.equal(result.executed, false);
    assert.deepEqual(JSON.parse(JSON.stringify(runCode(draftWorkflow(pin), [sign({ operation })]))), result);
    assert.equal(plan({ operation, availableAgents: [] }).status, "QUEUE_MISSING_CAPABILITY");
  }
  assert.equal(runCode(draftWorkflow(pin), [sign(), sign()]).status, "DENIED");
});
test("unsupported creative and build slots never become live by name", () => {
  for (const operation of ["web.design", "image.create", "video.create", "asset.3d", "grok.brief", "build.create"]) {
    const result = plan({ operation });
    assert.equal(result.status, "QUEUE_MISSING_CAPABILITY");
    assert.equal(result.agentId, undefined);
  }
});
test("no destructive, credential, email write or office operations even with approval", () => {
  for (const operation of ["gmail.send", "drive.write", "drive.delete", "iam.grant", "billing.admin",
    "office-intake", "shell", "__proto__", "constructor", ["quality.review"]])
    assert.equal(plan({ operation, approvalId: crypto.randomUUID() }).status, "DENIED");
});
test("spend and public release require independent approval and a missing executor", () => {
  for (const operation of ["release.public", "budget.spend"]) {
    assert.equal(plan({ operation }).status, "AWAITING_OWNER_APPROVAL");
    assert.equal(plan({ operation, approvalId: crypto.randomUUID() }).status, "QUEUE_MISSING_CAPABILITY");
  }
});
test("stops at two without progress, refuses missing or expired lease", () => {
  assert.equal(plan({ noProgress: 1 }).status, "NEEDS_LEDGER_COMMIT");
  for (const noProgress of [2, 3]) assert.equal(plan({ noProgress }).status, "STOPPED");
  assert.equal(plan({ lease: null }).status, "DENIED");
  for (const state of ["EXPIRED", "CONFLICT"]) assert.equal(plan({ lease: { id: leaseId, state } }).status, "BLOCKED_LEDGER");
  assert.equal(plan({ lease: { id: leaseId, state: "DUPLICATE" } }).status, "DUPLICATE");
});
test("only the external ledger can confirm reservation, including replays", async () => {
  const signed = sign();
  const ledger = { commitPlanOnce: async p => {
    assert.equal(p.leaseId, leaseId);
    assert.equal(p.artifactSha256, base.artifactSha256);
    return "COMMITTED";
  } };
  const accepted = await commitPlan(signed, pin, crypto, ledger);
  assert.equal(accepted.status, "PLAN_RECORDED");
  assert.equal(accepted.executed, false);
  const duplicate = await commitPlan(signed, pin, crypto, { commitPlanOnce: async () => "DUPLICATE" });
  assert.equal(duplicate.status, "DUPLICATE");
  assert.equal(duplicate.agentId, undefined);
  for (const failed of [null, { commitPlanOnce: async () => true }, { commitPlanOnce: async () => { throw Error("offline"); } }])
    assert.equal((await commitPlan(signed, pin, crypto, failed)).status, "BLOCKED_LEDGER");
});
