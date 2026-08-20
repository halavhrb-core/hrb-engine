import { describe, expect, it } from "vitest";
import {
  batchFingerprint,
  createEdgeCredential,
  isReadOnlySql,
  sha256,
  smartEdgeBatchSchema,
  smartEdgeRegistrationSchema,
} from "./contracts";

const EDGE_ID = "099e6bc3-6f38-472e-b3bd-9f708311760f";
const FINGERPRINT = "a".repeat(64);

describe("HRB Smart Edge contract", () => {
  it("accepts a consent-bound registration but rejects a non-fingerprint source", () => {
    const valid = smartEdgeRegistrationSchema.safeParse({
      edgeLabel: "قطع الغيار — جهاز الإدارة",
      sectorCode: "SPARE_PARTS",
      sourceKind: "POSTGRESQL_READ_ONLY",
      sourceFingerprint: FINGERPRINT,
      devicePublicKey: "ed25519-public-key-material-with-minimum-length",
      requestedBranches: ["main-warehouse"],
      consentReference: "CONSENT-2026-08-20-001",
    });
    expect(valid.success).toBe(true);
    expect(smartEdgeRegistrationSchema.safeParse({ ...valid.data, sourceFingerprint: "not-a-hash" }).success).toBe(false);
  });

  it("binds a receipt fingerprint to sequence, checkpoint, records, and source", () => {
    const batch = smartEdgeBatchSchema.parse({
      edgeId: EDGE_ID,
      sectorCode: "SPARE_PARTS",
      sourceFingerprint: FINGERPRINT,
      sequence: 1,
      checkpoint: { sourceCursor: "parts:updated:2026-08-20T10:00:00.000Z", observedAt: "2026-08-20T10:00:00.000Z" },
      records: [{ externalId: "SKU-001", entityType: "SPARE_PART", rawPayload: { name: "قطعة", sku: "SKU-001", quantity: 3 }, sourceCursor: "parts:1" }],
    });
    expect(batchFingerprint(batch)).toBe(batchFingerprint({ ...batch, records: [{ ...batch.records[0]!, rawPayload: { quantity: 3, sku: "SKU-001", name: "قطعة" } }] }));
    expect(batchFingerprint({ ...batch, sequence: 2 })).not.toBe(batchFingerprint(batch));
    expect(sha256(batch.records[0]!.rawPayload)).toHaveLength(64);
  });

  it("never classifies a mutating or multi-statement SQL command as read-only", () => {
    expect(isReadOnlySql("SELECT sku, quantity FROM inventory WHERE updated_at > $1")).toBe(true);
    expect(isReadOnlySql("WITH x AS (SELECT 1) SELECT * FROM x")).toBe(true);
    expect(isReadOnlySql("SELECT * FROM inventory; DELETE FROM inventory")).toBe(false);
    expect(isReadOnlySql("UPDATE inventory SET quantity = 0")).toBe(false);
    expect(isReadOnlySql("SELECT * FROM inventory FOR UPDATE")).toBe(false);
  });

  it("issues a one-time credential whose database representation is a hash only", () => {
    const credential = createEdgeCredential();
    expect(credential.value).toMatch(/^hrb_edge_/);
    expect(credential.hash).toMatch(/^[a-f0-9]{64}$/);
    expect(credential.hint).toHaveLength(4);
    expect(credential.hash).not.toContain(credential.value);
  });
});
