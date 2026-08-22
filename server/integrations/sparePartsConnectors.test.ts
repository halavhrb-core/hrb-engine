import { describe, expect, it } from "vitest";
import {
  SPARE_PARTS_SOURCE_CONNECTORS,
  getBlockedDiscoveryItems,
  getSparePartsSourceConnector,
} from "./sparePartsSources";
import {
  buildSandboxImportEnvelope,
  detectReplay,
} from "./canonicalSparePartsImport";

describe("Spare-parts connector discovery registry", () => {
  it("registers the three field-surveyed source candidates fail-closed", () => {
    expect(SPARE_PARTS_SOURCE_CONNECTORS.map((connector) => connector.id)).toEqual([
      "new_point_2026",
      "aman_alshamel",
      "hikvision_ids_7204huhi_m1_s",
    ]);

    for (const connector of SPARE_PARTS_SOURCE_CONNECTORS) {
      expect(connector.lifecycle).toBe("DISCOVERED");
      expect(connector.customerDataAllowed).toBe(false);
      expect(connector.writeBackEnabled).toBe(false);
      expect(connector.blockedUntilVerified.length).toBeGreaterThan(0);
    }
  });

  it("preserves the observed New Point data-path lead without claiming a database engine", () => {
    const connector = getSparePartsSourceConnector("new_point_2026");
    expect(connector?.displayName).toBe("New Point 2026 V6.210");
    expect(connector?.evidence.join(" ")).toContain("C:\\New Point\\Data");
    expect(getBlockedDiscoveryItems("new_point_2026")).toContain("database_engine");
  });

  it("keeps Hikvision on a security-device boundary", () => {
    const connector = getSparePartsSourceConnector("hikvision_ids_7204huhi_m1_s");
    expect(connector?.domain).toBe("security_device");
    expect(connector?.allowedInterfaces).toEqual(["official_isapi", "official_hikvision_sdk"]);
  });
});

describe("Canonical spare-parts sandbox import", () => {
  const syntheticProduct = {
    tenantId: "tenant-test-001",
    sourceSystem: "new_point_2026" as const,
    sourceRecordType: "item",
    sourceRecordId: "NP-ITEM-1001",
    sourceVersion: "1",
    canonicalEntityType: "product" as const,
    canonicalEntityId: "product-test-1001",
    mappingRevision: "spareparts-v1",
    classification: "synthetic" as const,
    processingPurpose: "sandbox_mapping" as const,
    payload: {
      sku: "TEST-1001",
      barcode: "6280000000001",
      name: "Synthetic Brake Pad",
      unit: "EA",
      price: 100,
      vatRate: 0.15,
    },
  };

  it("builds deterministic hash and idempotency keys for the same source record", () => {
    const first = buildSandboxImportEnvelope(syntheticProduct);
    const second = buildSandboxImportEnvelope({
      ...syntheticProduct,
      payload: {
        vatRate: 0.15,
        price: 100,
        unit: "EA",
        name: "Synthetic Brake Pad",
        barcode: "6280000000001",
        sku: "TEST-1001",
      },
    });

    expect(first.payloadHash).toBe(second.payloadHash);
    expect(first.idempotencyKey).toBe(second.idempotencyKey);
    expect(first.auditReference).toMatch(/^sandbox:new_point_2026:/);
    expect(first.reconciliationStatus).toBe("PENDING");
  });

  it("detects replay using the canonical idempotency key", () => {
    const envelope = buildSandboxImportEnvelope(syntheticProduct);
    const seen = new Set([envelope.idempotencyKey]);
    expect(detectReplay(envelope, seen)).toBe(true);
    expect(detectReplay(envelope, new Set())).toBe(false);
  });

  it("rejects empty tenant/source identity fields", () => {
    expect(() => buildSandboxImportEnvelope({ ...syntheticProduct, tenantId: "" })).toThrow(
      "tenantId is required",
    );
    expect(() => buildSandboxImportEnvelope({ ...syntheticProduct, sourceRecordId: "" })).toThrow(
      "sourceRecordId is required",
    );
  });

  it("prevents Hikvision metadata from entering accounting/business entities", () => {
    expect(() =>
      buildSandboxImportEnvelope({
        ...syntheticProduct,
        sourceSystem: "hikvision_ids_7204huhi_m1_s",
        canonicalEntityType: "sale",
        sourceRecordType: "event",
        sourceRecordId: "event-1",
      }),
    ).toThrow("security-device input cannot enter accounting/business canonical entities");

    const allowed = buildSandboxImportEnvelope({
      ...syntheticProduct,
      sourceSystem: "hikvision_ids_7204huhi_m1_s",
      canonicalEntityType: "device_event_metadata",
      sourceRecordType: "device-health",
      sourceRecordId: "device-health-1",
      payload: { status: "synthetic-online" },
    });
    expect(allowed.canonicalEntityType).toBe("device_event_metadata");
  });
});
