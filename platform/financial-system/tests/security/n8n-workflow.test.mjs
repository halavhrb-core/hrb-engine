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
  assert.match(raw, /HRB_FINANCIAL_STAGING_HOST/);
  assert.match(raw, /STAGING_HOST_MISMATCH/);
  assert.match(raw, /IP_LITERAL_TARGET_PROHIBITED/);
  assert.doesNotMatch(raw, /authorization|bearer|api[_-]?key/i);

  const validationNode = workflow.nodes.find(
    (node) => node.name === "Validate isolated target"
  );
  assert.ok(validationNode);
  const validate = new Function("$json", validationNode.parameters.jsCode);
  assert.equal(
    validate({
      baseUrl: ["https:", "//financial-staging.example.test"].join(""),
      approvedHost: "financial-staging.example.test"
    })[0].json.baseUrl,
    ["https:", "//financial-staging.example.test"].join("")
  );
  assert.equal(
    validate({
      baseUrl: ["http:", "//localhost:18080"].join(""),
      approvedHost: "localhost"
    })[0]
      .json.baseUrl,
    ["http:", "//localhost:18080"].join("")
  );
  assert.throws(
    () => validate({
      baseUrl: ["https:", "//other.example.test"].join(""),
      approvedHost: "financial-staging.example.test"
    }),
    /STAGING_HOST_MISMATCH/
  );
  assert.throws(
    () => validate({
      baseUrl: ["https:", "//10.0.0.5"].join(""),
      approvedHost: "10.0.0.5"
    }),
    /IP_LITERAL_TARGET_PROHIBITED/
  );
  assert.throws(
    () => validate({
      baseUrl: ["https:", "//hrb.it.com./"].join(""),
      approvedHost: "hrb.it.com"
    }),
    /FINANCIAL_PRODUCTION_TARGET_PROHIBITED/
  );
});
