#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_GATES = [
  "positiveTenantAHandoff",
  "positiveTenantBHandoff",
  "verifiedConnectionNotDowngraded",
  "localDisconnectClearsCredential",
  "setupMetadataPreserved",
  "reconnectDurablyRearmed",
  "crossTenantIsolation",
  "providerRevocationNotClaimed",
  "zeroOutboundTraffic",
];
const MANIFEST = [
  "server/routers/integrations.ts",
  "server/social-adapter-lifecycle.postgres.integration.test.ts",
  "scripts/verify-social-lifecycle-receipt.mjs",
  "scripts/verify-social-lifecycle-receipt.test.mjs",
];
const SUITE = "server/social-adapter-lifecycle.postgres.integration.test.ts";
const SHA_RE = /^[0-9a-f]{40}$/;
const HASH_RE = /^[0-9a-f]{64}$/;

export function validateSocialLifecycleReceipt(
  receipt,
  expectedSha = process.env.EXPECTED_CANDIDATE_SHA,
) {
  const errors = [];
  if (receipt?.schemaVersion !== 1) errors.push("schemaVersion must be 1");
  if (receipt?.receiptType !== "CI_POSTGRESQL_SOCIAL_LIFECYCLE") {
    errors.push("receiptType must be CI_POSTGRESQL_SOCIAL_LIFECYCLE");
  }
  if (!SHA_RE.test(receipt?.candidateSha ?? "")) {
    errors.push("candidateSha must be a lowercase 40-character SHA");
  }
  if (expectedSha && receipt?.candidateSha !== expectedSha) {
    errors.push("candidateSha does not match the checked-out commit");
  }
  if (receipt?.database !== "hrb_test") errors.push("database must be hrb_test");
  if (receipt?.testSuite !== SUITE) errors.push(`testSuite must be ${SUITE}`);
  if (!HASH_RE.test(receipt?.testSuiteSha256 ?? "")) {
    errors.push("testSuiteSha256 must be a lowercase SHA-256 digest");
  }
  if (!HASH_RE.test(receipt?.routerSha256 ?? "")) {
    errors.push("routerSha256 must be a lowercase SHA-256 digest");
  }
  if (JSON.stringify(receipt?.manifest) !== JSON.stringify(MANIFEST)) {
    errors.push("manifest must exactly match the reviewed lifecycle gate files");
  }
  if (receipt?.syntheticOnly !== true) errors.push("syntheticOnly must be true");
  if (receipt?.productionDataTouched !== false) {
    errors.push("productionDataTouched must be false");
  }
  if (receipt?.providerApiContacted !== false) {
    errors.push("providerApiContacted must be false");
  }
  if (receipt?.outboundMessagesOrPosts !== 0) {
    errors.push("outboundMessagesOrPosts must be zero");
  }
  if (receipt?.tenantFixture !== "TWO_POSITIVE_RUNTIME_GENERATED_TENANTS") {
    errors.push("tenantFixture must prove two positive synthetic tenants");
  }
  for (const gate of REQUIRED_GATES) {
    if (receipt?.gates?.[gate] !== "PASS") errors.push(`gates.${gate} must be PASS`);
  }
  const observed = Date.parse(receipt?.observedAt ?? "");
  if (!Number.isFinite(observed)) errors.push("observedAt must be an ISO timestamp");
  if (Number.isFinite(observed) && observed > Date.now() + 5 * 60_000) {
    errors.push("observedAt cannot be in the future");
  }
  if (errors.length) throw new Error(errors.join("; "));
  return receipt;
}

async function main() {
  const path = process.argv[2] ?? "artifacts/social-lifecycle-receipt.json";
  const receipt = JSON.parse(await readFile(path, "utf8"));
  validateSocialLifecycleReceipt(receipt);
  console.log(`SOCIAL_LIFECYCLE_RECEIPT=PASS sha=${receipt.candidateSha}`);
}

const invoked = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  main().catch(error => {
    console.error(`SOCIAL_LIFECYCLE_RECEIPT=FAIL ${error.message}`);
    process.exitCode = 1;
  });
}
