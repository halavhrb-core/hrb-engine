#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_GATES = [
  "positiveTenantAInsert",
  "positiveTenantBInsert",
  "connectionScopedIdentity",
  "ordinaryMemberReplayRejected",
  "inactiveActorReplayRejected",
  "exactReplayDeduplicated",
  "conflictingReplayRejected",
  "crossTenantReadIsolation",
  "reviewOnlyStates",
  "zeroProviderTraffic",
  "zeroFinancialInventoryPaymentEffects",
];
const MANIFEST = [
  ".github/workflows/hrb-canonical-ci.yml",
  "drizzle/0077_commerce_order_inbox.sql",
  "server/commerceOrderInbox.ts",
  "server/routers/commerceOrders.ts",
  "server/commerce-order-inbox.postgres.integration.test.ts",
  "scripts/verify-commerce-inbox-receipt.mjs",
  "scripts/verify-commerce-inbox-receipt.test.mjs",
  "scripts/verify-commerce-actor-race.test.mjs",
  "server/routers.ts",
];
const SUITE = "server/commerce-order-inbox.postgres.integration.test.ts";
const SHA_RE = /^[0-9a-f]{40}$/;
const HASH_RE = /^[0-9a-f]{64}$/;
const RUN_ID_RE = /^[1-9][0-9]{0,19}$/;

export function validateCommerceInboxReceipt(
  receipt,
  expectedSha = process.env.EXPECTED_CANDIDATE_SHA,
  expectedRunId,
) {
  const errors = [];
  if (receipt?.schemaVersion !== 1) errors.push("schemaVersion must be 1");
  if (receipt?.receiptType !== "CI_POSTGRESQL_COMMERCE_ORDER_INBOX") {
    errors.push("receiptType must be CI_POSTGRESQL_COMMERCE_ORDER_INBOX");
  }
  if (!SHA_RE.test(receipt?.candidateSha ?? "")) {
    errors.push("candidateSha must be a lowercase 40-character SHA");
  }
  if (expectedSha && receipt?.candidateSha !== expectedSha) {
    errors.push("candidateSha does not match the checked-out commit");
  }
  if (!RUN_ID_RE.test(receipt?.runId ?? "")) {
    errors.push("runId must be a positive decimal CI run id");
  }
  if (expectedRunId && receipt?.runId !== String(expectedRunId)) {
    errors.push("runId does not match the current CI run");
  }
  if (receipt?.database !== "hrb_test") errors.push("database must be hrb_test");
  if (receipt?.testSuite !== SUITE) errors.push(`testSuite must be ${SUITE}`);
  for (const field of [
    "manifestSha256",
    "testSuiteSha256",
    "serviceSha256",
    "routerSha256",
    "migrationSha256",
  ]) {
    if (!HASH_RE.test(receipt?.[field] ?? "")) {
      errors.push(`${field} must be a lowercase SHA-256 digest`);
    }
  }
  if (JSON.stringify(receipt?.manifest) !== JSON.stringify(MANIFEST)) {
    errors.push("manifest must exactly match the reviewed commerce inbox gate files");
  }
  if (receipt?.syntheticOnly !== true) errors.push("syntheticOnly must be true");
  if (receipt?.productionDataTouched !== false) {
    errors.push("productionDataTouched must be false");
  }
  if (receipt?.providerApiContacted !== false) {
    errors.push("providerApiContacted must be false");
  }
  if (receipt?.accountingPostings !== 0) errors.push("accountingPostings must be zero");
  if (receipt?.inventoryMovements !== 0) errors.push("inventoryMovements must be zero");
  if (receipt?.paymentAttempts !== 0) errors.push("paymentAttempts must be zero");
  if (receipt?.liveWebhookAccepted !== false) errors.push("liveWebhookAccepted must be false");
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

export async function calculateCommerceInboxManifest(root = process.cwd()) {
  const entries = await Promise.all(
    MANIFEST.map(async path => ({
      path,
      sha256: createHash("sha256").update(await readFile(resolve(root, path))).digest("hex"),
    })),
  );
  return {
    manifestSha256: createHash("sha256")
      .update(JSON.stringify(entries))
      .digest("hex"),
    fileSha256: Object.fromEntries(entries.map(entry => [entry.path, entry.sha256])),
  };
}

export async function verifyCommerceInboxManifest(receipt, root = process.cwd()) {
  const actual = await calculateCommerceInboxManifest(root);
  const expected = {
    manifestSha256: actual.manifestSha256,
    testSuiteSha256: actual.fileSha256[SUITE],
    serviceSha256: actual.fileSha256["server/commerceOrderInbox.ts"],
    routerSha256: actual.fileSha256["server/routers/commerceOrders.ts"],
    migrationSha256: actual.fileSha256["drizzle/0077_commerce_order_inbox.sql"],
  };
  const mismatches = Object.entries(expected)
    .filter(([field, digest]) => receipt?.[field] !== digest)
    .map(([field]) => field);
  if (mismatches.length) {
    throw new Error(`receipt digests do not match reviewed files: ${mismatches.join(", ")}`);
  }
  return receipt;
}

async function main() {
  const path = process.argv[2] ?? "artifacts/commerce-inbox-receipt.json";
  const receipt = JSON.parse(await readFile(path, "utf8"));
  validateCommerceInboxReceipt(
    receipt,
    process.env.EXPECTED_CANDIDATE_SHA,
    process.env.GITHUB_RUN_ID,
  );
  await verifyCommerceInboxManifest(receipt);
  console.log(`COMMERCE_INBOX_RECEIPT=PASS sha=${receipt.candidateSha}`);
}

const invoked = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  main().catch(error => {
    console.error(`COMMERCE_INBOX_RECEIPT=FAIL ${error.message}`);
    process.exitCode = 1;
  });
}


