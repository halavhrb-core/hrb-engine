/** Offline only. Node 24 with repository dependencies. No real credentials or provider calls. */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { INTEGRATION_CATALOG } from "../shared/integration-catalog.ts";
import { setupSchema, credentialSchema } from "../shared/connection-setup.ts";

import { evaluateConnectorGateway, CONNECTOR_GATEWAY_CONTRACT_VERSION } from "../shared/connector-gateway-contract.ts";
import { stripUnverifiedTenantAuthorization } from "../server/_core/tenantAuthorizationSanitizer.ts";

// Permit the two extensionless application imports with the native Node TS loader.
const hook = registerHooks({
  resolve(specifier, context, nextResolve) {
    return nextResolve(["../../shared/connector-gateway-contract", "./connection-setup"].includes(specifier)
      ? specifier + ".ts" : specifier, context);
  },
});
const { connectorGatewaySyntheticInputSchema, evaluateSyntheticConnectorGateway }
  = await import("../server/integrations/connectorGatewayAdmission.ts");
const { pathSelectionSchema, serviceForProvider } = await import("../shared/integration-fabric.ts");
hook.deregister();

const now = new Date("2026-12-17T01:00:00.000Z");
const catalogIds = INTEGRATION_CATALOG.map(item => item.id);
function fixture(id) {
  // This generic test fixture exercises *identifier compatibility*. It is not
  // a provider contract, device protocol assignment or a real receipt.
  return {
    connectorId: id, providerId: id, domain: "SERVICE", protocol: "HTTPS_API",
    officialProtocol: true,
    endpoint: { baseUrl: "https://offline.example.invalid/",
      dnsPolicy: "RESOLVE_AND_REJECT_PRIVATE_AT_CONNECT_TIME" },
    permissions: { requestedScopes: ["test.read"], approvedScopes: ["test.read"],
      writeMode: "READ_ONLY", writeApprovalRef: null },
    security: { credentialType: "API_KEY", credentialRef: "secret://connector/" + id + "/fixture",
      signature: { required: false, algorithm: "NONE", keyRef: null },
      accessTokenExpiresAt: null, refreshBeforeSeconds: null },
    resilience: { timeoutMs: 2000, maxAttempts: 1, respectRetryAfter: true,
      rateLimit: { requests: 1, windowSeconds: 60, maxConcurrency: 1 } },
    connectionTest: {status: "PASS", receiptId: "offline-" + id, testedAt: now.toISOString()},
  };
}
function direct(input) {
  return evaluateConnectorGateway({ ...input, contractVersion: CONNECTOR_GATEWAY_CONTRACT_VERSION,
    tenantBinding: "SERVER_CONTEXT_ONLY", admission: {mode:"SYNTHETIC_ONLY", verificationReceiptId:null} }, now);
}

test("the catalog has 28 distinct, optional entries", () => {
  assert.equal(catalogIds.length, 28);
  assert.equal(new Set(catalogIds).size, 28);
  assert.ok(INTEGRATION_CATALOG.every(item => item.optionalForTenant));
});
for (const [i, id] of catalogIds.entries()) {
  test(id + " / identifier and setup contracts, no live authorization", () => {
    const input = fixture(id);
    const state = id === "google_maps" ? "DEFERRED" : "READY_SYNTHETIC";
    assert.equal(direct(input).state, state);
    const server = evaluateSyntheticConnectorGateway(connectorGatewaySyntheticInputSchema.parse(input), now);
    assert.equal(server.evaluation.state, state);
    assert.equal(server.tenantBinding, "SERVER_CONTEXT_ONLY");
    assert.equal(server.liveAdmissionAuthorized, false);
    assert.equal(server.persisted, false);
    assert.equal(server.providerContacted, false);
    assert.ok(setupSchema.safeParse({integrationId:id, sourceAlias:"test only"}).success);
    const service = serviceForProvider(id);
    if (service) {
      assert.ok(pathSelectionSchema.safeParse({ serviceId:service.id, path:"LINK_EXISTING",
        providerIntegrationId:id, expectedRevision:0,
        idempotencyKey:"234d4d12-3587-4837-935b-a0f37d8b7c6d" }).success);
    }
  });
  test(id + " / reject foreign secret reference, inline material and tenant override", () => {
    const input = fixture(id);
    const other = catalogIds[(i+1) % catalogIds.length];
    input.security.credentialRef = fixture(other).security.credentialRef;
    const res = evaluateSyntheticConnectorGateway(connectorGatewaySyntheticInputSchema.parse(input), now);
    assert.equal(res.evaluation.ready, false);
    assert.ok(res.evaluation.blockers.includes("SECRET_REFERENCE_SCOPE_INVALID"));
    assert.equal(res.providerContacted, false);
    for (const extra of [{tenantId:"B"},{organization_id:"B"},{admission:{mode:"LIVE_VERIFIED"}},{token:"test"}]) {
      assert.equal(connectorGatewaySyntheticInputSchema.safeParse({...input,...extra}).success, false);
    }
  });
}
test("only x may use a one-character id, and it has no credential handler", () => {
  for (const id of ["a","0","X","-","_",""]) {
    const input = fixture(id);
    assert.equal(connectorGatewaySyntheticInputSchema.safeParse(input).success, false);
    assert.equal(direct(input).ready, false);
    assert.equal(setupSchema.safeParse({integrationId:id,sourceAlias:"test only"}).success, false);
  }
  assert.equal(credentialSchema.safeParse({integrationId:"x",accessToken:"offline-fixture-only"}).success, false);
});
test("remove both unverified tenant and role before resolving membership", () => {
  const identity = {id: 7, tenantId:"A", tenantRole:"admin", role:"member"};
  assert.deepEqual(stripUnverifiedTenantAuthorization(identity),{id:7,role:"member"});
  assert.equal(identity.tenantId,"A");
});
