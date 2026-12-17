import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const migration = await readFile(
  "drizzle/0078_whatsapp_account_identity.sql",
  "utf8",
);
const schemaGate = await readFile(
  "scripts/assert-latest-canonical-schema.sh",
  "utf8",
);
const store = await readFile(
  "server/integrations/whatsappStore.ts",
  "utf8",
);
const postgresSuite = await readFile(
  "server/integrations/whatsappStore.postgres.integration.test.ts",
  "utf8",
);

test("binds webhook rows to tenant, WABA and phone together", () => {
  assert.match(
    migration,
    /FOREIGN KEY \(tenant_id, waba_id, phone_number_id\)[\s\S]*REFERENCES whatsapp_business_accounts \(tenant_id, waba_id, phone_number_id\)/,
  );
  assert.match(
    migration,
    /VALIDATE CONSTRAINT whatsapp_webhook_events_account_identity_fk/,
  );
});

test("rejects malformed stored payload digests", () => {
  assert.match(
    migration,
    /CHECK \(payload_sha256 ~ '\^\[0-9a-f\]\{64\}\$'\)/,
  );
  assert.match(
    migration,
    /VALIDATE CONSTRAINT whatsapp_webhook_events_payload_digest_ck/,
  );
});

test("requires the exact raw payload digest for webhook replay deduplication", () => {
  assert.match(
    store,
    /content_encrypted,[\s\n]+payload_sha256[\s\S]*String\(row\.payload_sha256\) === event\.payloadSha256/,
  );
  assert.match(
    postgresSuite,
    /"a"\.repeat\(64\)[\s\S]*deduplicated: 1[\s\S]*"c"\.repeat\(64\)[\s\S]*rejects\.toThrow\("WHATSAPP_EVENT_CONFLICT"\)/,
  );
});

test("canonical schema gate requires both validated constraints", () => {
  assert.match(schemaGate, /WHATSAPP_EVENT_IDENTITY_FOREIGN_KEY/);
  assert.match(schemaGate, /WHATSAPP_EVENT_PAYLOAD_DIGEST/);
  const latest = schemaGate.match(/LATEST_SCHEMA_THROUGH=(\d{4})\b/);
  assert.ok(latest && Number(latest[1]) >= 78, "schema must include migration 0078");
});

