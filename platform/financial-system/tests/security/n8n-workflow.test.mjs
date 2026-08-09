import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const workflowUrl = new URL(
  "../../../../integrations/n8n/workflows/hrb-financial-isolated-staging-verification.json",
  import.meta.url
);

test("tracked n8n financial verification is manual, read-only, and inactive", async () => {
  const raw = await readFile(workflowUrl, "utf8");
  const workflow = JSON.parse(raw);
  assert.equal(workflow.active, false);
  assert.equal(workflow.settings.callerPolicy, "workflowsFromSameOwner");
  assert.equal(
    workflow.nodes.some((node) => /webhook/i.test(node.type)),
    false
  );
  assert.equal(
    workflow.nodes.some((node) => Object.hasOwn(node, "credentials")),
    false
  );
  const requests = workflow.nodes.filter(
    (node) => node.type === "n8n-nodes-base.httpRequest"
  );
  assert.equal(requests.length, 3);
  assert.ok(requests.every((node) => {
    const method = node.parameters.method ?? "GET";
    return method === "GET";
  }));
  const requestDefinitions = requests.map(
    (node) => String(node.parameters.url)
  ).join("\n");
  assert.match(requestDefinitions, /\/health/);
  assert.match(requestDefinitions, /\/ready/);
  assert.match(requestDefinitions, /\/v1\/capabilities/);
  assert.doesNotMatch(requestDefinitions, /journal|invoice|webhook/i);
  assert.match(raw, /FINANCIAL_PRODUCTION_TARGET_PROHIBITED/);
  assert.match(raw, /HRB_FINANCIAL_STAGING_URL/);
  assert.doesNotMatch(raw, /authorization|bearer|api[_-]?key/i);
});
