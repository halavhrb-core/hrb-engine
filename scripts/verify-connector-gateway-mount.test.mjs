import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const admission = readFileSync("server/integrations/connectorGatewayAdmission.ts", "utf8");
const router = readFileSync("server/routers/integrations.ts", "utf8");
const workflow = readFileSync(".github/workflows/hrb-canonical-ci.yml", "utf8");

test("server owns connector contract, tenant binding and admission mode", () => {
  assert.match(admission, /contractVersion: CONNECTOR_GATEWAY_CONTRACT_VERSION/);
  assert.match(admission, /tenantBinding: "SERVER_CONTEXT_ONLY"/);
  assert.match(admission, /mode: "SYNTHETIC_ONLY"/);
  assert.doesNotMatch(admission, /mode:\s*input\./);
});

test("strict input has no caller-controlled tenant or live-admission fields", () => {
  const schema = admission.slice(
    admission.indexOf("export const connectorGatewaySyntheticInputSchema"),
    admission.indexOf("export type ConnectorGatewaySyntheticInput"),
  );
  assert.doesNotMatch(schema, /tenantId|tenant_id|organizationId|organization_id/);
  assert.doesNotMatch(schema, /admission|contractVersion/);
  assert.match(schema, /\.strict\(\)/);
});

test("mounted base URL rejects query and fragment material before assessment", () => {
  assert.match(admission, /url\.search\.length === 0 && url\.hash\.length === 0/);
  assert.match(admission, /Connector base URL must not contain query or fragment material/);
});

test("mounted connector id is canonical before it can scope a secret reference", () => {
  assert.match(admission, /Connector id must be canonical/);
  assert.match(admission, /\^\[a-z0-9\]/);
});

test("mounted provider id is canonical before deferred-provider routing", () => {
  assert.match(admission, /Provider id must be canonical/);
  assert.match(admission, /providerId: z\.string\(\)\.trim\(\)\.min\(2\)\.max\(64\)/);
});

test("mounted procedure requires admitted enterprise and integration manager", () => {
  assert.match(
    router,
    /evaluateSyntheticConnector:\s*admittedEnterpriseProcedure\("integrations",\s*"integrations"\)/,
  );
  assert.match(router, /evaluateSyntheticConnector[\s\S]*requireIntegrationManager\(ctx\.user\)/);
  assert.match(router, /evaluateSyntheticConnector[\s\S]*resolveTenantId\(ctx\.user\)/);
  assert.match(router, /evaluateSyntheticConnector[\s\S]*evaluateSyntheticConnectorGateway\(input\)/);
});

test("assessment discloses no tenant id and performs no provider or persistence operation", () => {
  const fn = admission.slice(admission.indexOf("export function evaluateSyntheticConnectorGateway"));
  assert.match(fn, /providerContacted: false/);
  assert.match(fn, /persisted: false/);
  assert.match(fn, /liveAdmissionAuthorized: false/);
  assert.doesNotMatch(fn, /fetch\(|axios|http\.request|https\.request|getDb\(|sql\`/);
});

test("canonical CI runs both connector contract and server mount checks", () => {
  assert.match(workflow, /node --test scripts\/verify-connector-gateway-contract\.test\.mjs/);
  assert.match(workflow, /node --test scripts\/verify-connector-gateway-mount\.test\.mjs/);
});


