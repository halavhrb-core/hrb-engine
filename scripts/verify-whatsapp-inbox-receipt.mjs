#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED_GATES = [
  "disposableDatabaseEndpointValidated",
  "activePhoneAndWabaAccepted",
  "wrongWabaRejected",
  "databaseAccountIdentityBound",
  "payloadDigestConstrained",
  "positiveTenantAInbox",
  "positiveTenantBInbox",
  "crossTenantReadIsolation",
  "exactReplayDeduplicated",
  "conflictingReplayRejected",
  "contentEncryptedAtRest",
  "decryptedInboxExact",
];
const MANIFEST = [
  "drizzle/0078_whatsapp_account_identity.sql",
  "scripts/assert-latest-canonical-schema.sh",
  "server/integrations/whatsappAcceptanceSafety.ts",
  "server/integrations/whatsappAcceptanceSafety.test.ts",
  "server/integrations/whatsappStore.ts",
  "server/integrations/whatsappStore.postgres.integration.test.ts",
  "scripts/verify-whatsapp-account-identity.test.mjs",
  "scripts/verify-whatsapp-inbox-receipt.mjs",
  "scripts/verify-whatsapp-inbox-receipt.test.mjs",
];
const SHA_RE = /^[0-9a-f]{40}$/;
const HASH_RE = /^[0-9a-f]{64}$/;
const SUITE =
  "server/integrations/whatsappStore.postgres.integration.test.ts";

export function validateWhatsAppInboxReceipt(
  receipt,
  expectedSha = process.env.EXPECTED_CANDIDATE_SHA,
) {
  const errors = [];
  if (receipt?.schemaVersion !== 1) errors.push("schemaVersion must be 1");
  if (receipt?.receiptType !== "CI_POSTGRESQL_WHATSAPP_INBOX") {
    errors.push("receiptType must be CI_POSTGRESQL_WHATSAPP_INBOX");
  }
  if (!SHA_RE.test(receipt?.candidateSha ?? "")) {
    errors.push("candidateSha must be a lowercase 40-character SHA");
  }
  if (expectedSha && receipt?.candidateSha !== expectedSha) {
    errors.push("candidateSha does not match the checked-out commit");
  }
  if (receipt?.database !== "hrb_test") {
    errors.push("database must be the disposable hrb_test database");
  }
  if (receipt?.databaseEndpointScope !== "NUMERIC_LOOPBACK_ONLY") {
    errors.push("databaseEndpointScope must be NUMERIC_LOOPBACK_ONLY");
  }
  if (receipt?.testSuite !== SUITE) errors.push(`testSuite must be ${SUITE}`);
  if (!HASH_RE.test(receipt?.testSuiteSha256 ?? "")) {
    errors.push("testSuiteSha256 must be a lowercase SHA-256 digest");
  }
  if (!HASH_RE.test(receipt?.storeSha256 ?? "")) {
    errors.push("storeSha256 must be a lowercase SHA-256 digest");
  }
  if (!HASH_RE.test(receipt?.migrationSha256 ?? "")) {
    errors.push("migrationSha256 must be a lowercase SHA-256 digest");
  }
  if (!HASH_RE.test(receipt?.schemaGateSha256 ?? "")) {
    errors.push("schemaGateSha256 must be a lowercase SHA-256 digest");
  }
  if (JSON.stringify(receipt?.manifest) !== JSON.stringify(MANIFEST)) {
    errors.push("manifest must exactly match the reviewed WhatsApp gate files");
  }
  if (!HASH_RE.test(receipt?.manifestSha256 ?? "")) {
    errors.push("manifestSha256 must be a lowercase SHA-256 digest");
  }
  if (receipt?.syntheticOnly !== true) errors.push("syntheticOnly must be true");
  if (receipt?.productionDataTouched !== false) {
    errors.push("productionDataTouched must be false");
  }
  if (receipt?.metaApiContacted !== false) {
    errors.push("metaApiContacted must be false");
  }
  if (receipt?.outboundMessages !== 0) {
    errors.push("outboundMessages must be zero");
  }
  if (receipt?.tenantFixture !== "TWO_POSITIVE_RUNTIME_GENERATED_TENANTS") {
    errors.push("tenantFixture must prove two positive synthetic tenants");
  }
  for (const gate of REQUIRED_GATES) {
    if (receipt?.gates?.[gate] !== "PASS") {
      errors.push(`gates.${gate} must be PASS`);
    }
  }
  const observed = Date.parse(receipt?.observedAt ?? "");
  if (!Number.isFinite(observed)) {
    errors.push("observedAt must be an ISO-8601 timestamp");
  }
  if (Number.isFinite(observed) && observed > Date.now() + 5 * 60_000) {
    errors.push("observedAt cannot be in the future");
  }
  if (errors.length) throw new Error(errors.join("; "));
  return receipt;
}

export async function calculateWhatsAppInboxManifest(root = process.cwd()) {
  const entries = await Promise.all(
    MANIFEST.map(async path => ({
      path,
      sha256: createHash("sha256")
        .update(await readFile(resolve(root, path)))
        .digest("hex"),
    })),
  );
  return {
    manifestSha256: createHash("sha256")
      .update(JSON.stringify(entries))
      .digest("hex"),
    fileSha256: Object.fromEntries(entries.map(entry => [entry.path, entry.sha256])),
  };
}

export async function verifyWhatsAppInboxManifest(receipt, root = process.cwd()) {
  const observed = await calculateWhatsAppInboxManifest(root);
  const expectedFiles = {
    testSuiteSha256: SUITE,
    storeSha256: "server/integrations/whatsappStore.ts",
    migrationSha256: "drizzle/0078_whatsapp_account_identity.sql",
    schemaGateSha256: "scripts/assert-latest-canonical-schema.sh",
  };
  const errors = [];
  if (receipt?.manifestSha256 !== observed.manifestSha256) {
    errors.push("manifestSha256 does not match the reviewed working tree");
  }
  for (const [field, path] of Object.entries(expectedFiles)) {
    if (receipt?.[field] !== observed.fileSha256[path]) {
      errors.push(`${field} does not match ${path}`);
    }
  }
  if (errors.length) throw new Error(errors.join("; "));
  return observed;
}

async function main() {
  const path =
    process.argv[2] ?? "artifacts/whatsapp-inbox-receipt.json";
  const receipt = JSON.parse(await readFile(path, "utf8"));
  validateWhatsAppInboxReceipt(receipt);
  await verifyWhatsAppInboxManifest(receipt);
  console.log(`WHATSAPP_INBOX_RECEIPT=PASS sha=${receipt.candidateSha}`);
}
const invoked =
  process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  main().catch(error => {
    console.error(`WHATSAPP_INBOX_RECEIPT=FAIL ${error.message}`);
    process.exitCode = 1;
  });
}
