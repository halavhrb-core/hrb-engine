import assert from "node:assert/strict";

const baseArgument = process.argv[2];
assert.ok(baseArgument, "staging base address is required");
const base = new URL(baseArgument);
assert.ok(["http:", "https:"].includes(base.protocol), "staging address must use HTTP(S)");

async function fetchJson(path) {
  const response = await fetch(new URL(path, base), {
    cache: "no-store",
    signal: AbortSignal.timeout(5_000)
  });
  const body = await response.json();
  assert.equal(response.ok, true, `${path}: ${response.status} ${JSON.stringify(body)}`);
  return body;
}

const web = await fetchJson("/health");
assert.equal(web.service, "hrb-financial-web");
assert.equal(web.status, "ok");

const readiness = await fetchJson("/api/ready");
assert.equal(readiness.status, "ready");
assert.equal(readiness.checks.database, "ready");
assert.equal(readiness.externalIntegrationsEnabled, false);

const capabilities = await fetchJson("/api/v1/capabilities");
assert.equal(capabilities.mode, "isolated");
assert.equal(capabilities.outboundIntegrations, "disabled");
assert.equal(capabilities.financialPosting, "domain-controlled");

process.stdout.write(`${JSON.stringify({
  result: "pass",
  database: readiness.checks.database,
  integrations: capabilities.outboundIntegrations
})}\n`);
