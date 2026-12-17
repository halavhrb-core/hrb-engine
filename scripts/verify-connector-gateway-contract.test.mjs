import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync("shared/connector-gateway-contract.ts", "utf8");
const tests = readFileSync("shared/connector-gateway-contract.test.ts", "utf8");

test("gateway contract is versioned and provider-neutral", () => {
  assert.match(source, /hrb\.connector-gateway\.v1/);
  assert.match(source, /"SPACE", "FLEET", "EXPERT", "SERVICE"/);
});

test("tenant separation is server-context only", () => {
  assert.match(source, /tenantBinding: "SERVER_CONTEXT_ONLY"/);
  assert.match(source, /TENANT_IDENTIFIER_FORBIDDEN/);
});

test("endpoint policy requires public HTTPS and connect-time DNS recheck", () => {
  assert.match(source, /ENDPOINT_NOT_PUBLIC_HTTPS/);
  assert.match(source, /ENDPOINT_QUERY_FRAGMENT_FORBIDDEN/);
  assert.match(source, /url\.search\.length > 0 \|\| url\.hash\.length > 0/);
  assert.match(source, /RESOLVE_AND_REJECT_PRIVATE_AT_CONNECT_TIME/);
});

test("endpoint normalization closes trailing-dot and mapped-IP SSRF forms", () => {
  assert.ok(source.includes('.replace(/' + '\\' + '.+$/, "")'));
  assert.ok(source.includes('host.endsWith(".localhost")'));
  assert.match(source, /mappedIpv4Host/);
  assert.match(source, /isNonPublicIpv4\(mapped\)/);
  assert.match(tests, /normalized loopback, private and reserved endpoint/);
});

test("runtime protocol discrimination fails closed", () => {
  assert.match(source, /PROVIDER_PROTOCOL_UNSUPPORTED/);
  assert.match(source, /CONNECTOR_PROTOCOLS as readonly string\[\]/);
  assert.match(tests, /rejects an unsupported runtime protocol/);
});

test("permissions fail closed for wildcard, unapproved scope and writes", () => {
  assert.match(source, /SCOPE_WILDCARD_FORBIDDEN/);
  assert.match(source, /SCOPE_NOT_APPROVED/);
  assert.match(source, /WRITE_APPROVAL_REQUIRED/);
});

test("webhook and export signatures use secret references", () => {
  assert.match(source, /SIGNED_WEBHOOK.*SIGNED_EXPORT|SIGNED_WEBHOOK" \| "SIGNED_EXPORT"/s);
  assert.match(source, /SIGNATURE_REQUIRED/);
  assert.match(source, /secret:\/\/connector\//);
});

test("secret references are canonical and bound to their connector", () => {
  assert.match(source, /CONNECTOR_IDENTIFIER_INVALID/);
  assert.match(source, /SECRET_REFERENCE_SCOPE_INVALID/);
  assert.match(source, /secretReferenceStatus/);
  assert.match(source, /segments\[0\] === connectorId/);
  assert.match(tests, /rejects credential and signature references owned by another connector/);
  assert.match(tests, /rejects ambiguous secret reference/);
});

test("timeout, retry and rate limits are bounded", () => {
  assert.match(source, /timeoutMs < 1_000 \|\| manifest\.resilience\.timeoutMs > 30_000/);
  assert.match(source, /maxAttempts < 1 \|\| manifest\.resilience\.maxAttempts > 5/);
  assert.match(source, /RATE_LIMIT_INVALID/);
});

test("OAuth refresh fails before expiry", () => {
  assert.match(source, /OAUTH_REFRESH_POLICY_REQUIRED/);
  assert.match(source, /TOKEN_REFRESH_REQUIRED/);
});

test("connection test and live admission require separate receipts", () => {
  assert.match(source, /CONNECTION_TEST_RECEIPT_REQUIRED/);
  assert.match(source, /LIVE_ADMISSION_RECEIPT_REQUIRED/);
});

test("provider identifiers are canonical before deferred-provider routing", () => {
  assert.match(source, /PROVIDER_IDENTIFIER_INVALID/);
  assert.match(source, /PROVIDER_ID_RE/);
  assert.match(source, /PROVIDER_ID_RE\.test\(manifest\.providerId\)/);
  assert.match(tests, /rejects non-canonical provider id/);
  assert.match(tests, /google_maps\?billing=enabled/);
});

test("Google Maps remains deferred", () => {
  assert.match(source, /DEFERRED_CONNECTOR_IDS = \["google_maps"\]/);
  assert.match(tests, /keeps Google Maps deferred/);
});

test("unit suite covers all four connector domains", () => {
  for (const domain of ["SPACE", "FLEET", "EXPERT", "SERVICE"]) assert.match(source, new RegExp("\\b" + domain + "\\b"));
});

test("unit suite covers separation, signature, timeout, refresh and rate limits", () => {
  for (const marker of [
    "rejects caller-supplied tenant identifiers",
    "requires signed webhook evidence",
    "bounds timeouts, retries, concurrency",
    "requires OAuth refresh",
  ]) assert.match(tests, new RegExp(marker));
});


