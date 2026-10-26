import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

import {
  calculateWhatsAppInboxManifest,
  validateWhatsAppInboxReceipt,
  verifyWhatsAppInboxManifest,
} from "./verify-whatsapp-inbox-receipt.mjs";

const sha = "a".repeat(40);
const manifest = [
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
const base = {
  schemaVersion: 1,
  receiptType: "CI_POSTGRESQL_WHATSAPP_INBOX",
  candidateSha: sha,
  database: "hrb_test",
  databaseEndpointScope: "NUMERIC_LOOPBACK_ONLY",
  syntheticOnly: true,
  productionDataTouched: false,
  metaApiContacted: false,
  outboundMessages: 0,
  tenantFixture: "TWO_POSITIVE_RUNTIME_GENERATED_TENANTS",
  testSuite: "server/integrations/whatsappStore.postgres.integration.test.ts",
  testSuiteSha256: "b".repeat(64),
  storeSha256: "c".repeat(64),
  migrationSha256: "d".repeat(64),
  schemaGateSha256: "e".repeat(64),
  manifest,
  manifestSha256: "f".repeat(64),
  gates: {
    disposableDatabaseEndpointValidated: "PASS",
    activePhoneAndWabaAccepted: "PASS",
    wrongWabaRejected: "PASS",
    databaseAccountIdentityBound: "PASS",
    payloadDigestConstrained: "PASS",
    positiveTenantAInbox: "PASS",
    positiveTenantBInbox: "PASS",
    crossTenantReadIsolation: "PASS",
    exactReplayDeduplicated: "PASS",
    conflictingReplayRejected: "PASS",
    contentEncryptedAtRest: "PASS",
    decryptedInboxExact: "PASS",
  },
  observedAt: new Date().toISOString(),
};

test("accepts exact-SHA synthetic PostgreSQL WhatsApp evidence", () => {
  assert.equal(validateWhatsAppInboxReceipt(structuredClone(base), sha).candidateSha, sha);
});
test("rejects missing numeric-loopback database proof", () => {
  const receipt = structuredClone(base);
  receipt.databaseEndpointScope = "UNVERIFIED";
  receipt.gates.disposableDatabaseEndpointValidated = "FAIL";
  assert.throws(
    () => validateWhatsAppInboxReceipt(receipt, sha),
    /databaseEndpointScope.*disposableDatabaseEndpointValidated/,
  );
});

test("rejects another candidate SHA", () => {
  assert.throws(
    () => validateWhatsAppInboxReceipt(structuredClone(base), "d".repeat(40)),
    /candidateSha does not match/,
  );
});
test("rejects missing WABA, tenant or conflict gates", () => {
  const receipt = structuredClone(base);
  receipt.gates.wrongWabaRejected = "FAIL";
  receipt.gates.databaseAccountIdentityBound = undefined;
  receipt.gates.payloadDigestConstrained = "FAIL";
  receipt.gates.crossTenantReadIsolation = undefined;
  receipt.gates.conflictingReplayRejected = "FAIL";
  assert.throws(
    () => validateWhatsAppInboxReceipt(receipt, sha),
    /wrongWabaRejected.*databaseAccountIdentityBound.*payloadDigestConstrained.*crossTenantReadIsolation.*conflictingReplayRejected/,
  );
});

test("rejects production, Meta contact or outbound traffic", () => {
  const receipt = structuredClone(base);
  receipt.database = "hrb_production";
  receipt.productionDataTouched = true;
  receipt.metaApiContacted = true;
  receipt.outboundMessages = 1;
  assert.throws(
    () => validateWhatsAppInboxReceipt(receipt, sha),
    /database.*productionDataTouched.*metaApiContacted.*outboundMessages/,
  );
});

test("rejects an altered manifest or unbound file digests", () => {
  const receipt = structuredClone(base);
  receipt.manifest = [...manifest, "unreviewed.ts"];
  receipt.testSuiteSha256 = "bad";
  receipt.storeSha256 = "";
  receipt.migrationSha256 = "bad";
  receipt.schemaGateSha256 = "";
  assert.throws(
    () => validateWhatsAppInboxReceipt(receipt, sha),
    /testSuiteSha256.*storeSha256.*migrationSha256.*schemaGateSha256.*manifest/,
  );
});


test("binds receipt digests to exact working-tree bytes", async () => {
  const root = await mkdtemp(join(tmpdir(), "hrb-whatsapp-receipt-"));
  try {
    for (const path of manifest) {
      const target = join(root, path);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, `exact:${path}\n`, "utf8");
    }
    const observed = await calculateWhatsAppInboxManifest(root);
    const receipt = structuredClone(base);
    receipt.manifestSha256 = observed.manifestSha256;
    receipt.testSuiteSha256 =
      observed.fileSha256["server/integrations/whatsappStore.postgres.integration.test.ts"];
    receipt.storeSha256 =
      observed.fileSha256["server/integrations/whatsappStore.ts"];
    receipt.migrationSha256 =
      observed.fileSha256["drizzle/0078_whatsapp_account_identity.sql"];
    receipt.schemaGateSha256 =
      observed.fileSha256["scripts/assert-latest-canonical-schema.sh"];
    await verifyWhatsAppInboxManifest(receipt, root);

    await writeFile(
      join(root, "server/integrations/whatsappStore.ts"),
      "tampered\n",
      "utf8",
    );
    await assert.rejects(
      verifyWhatsAppInboxManifest(receipt, root),
      /manifestSha256.*storeSha256/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
