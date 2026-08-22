import { createHash } from "node:crypto";
import type { SparePartsSourceConnectorId } from "./sparePartsSources";
import { getSparePartsSourceConnector } from "./sparePartsSources";

export type CanonicalEntityType =
  | "product"
  | "inventory_balance"
  | "customer"
  | "supplier"
  | "sale"
  | "purchase"
  | "return"
  | "payment"
  | "accounting_reference"
  | "device_event_metadata";

export interface SandboxImportInput {
  tenantId: string;
  sourceSystem: SparePartsSourceConnectorId;
  sourceRecordType: string;
  sourceRecordId: string;
  sourceVersion?: string;
  canonicalEntityType: CanonicalEntityType;
  canonicalEntityId?: string;
  mappingRevision: string;
  classification: "synthetic" | "test";
  processingPurpose: "sandbox_mapping" | "sandbox_reconciliation" | "connector_verification";
  payload: unknown;
}

export interface CanonicalImportEnvelope extends SandboxImportInput {
  importedAt: string;
  idempotencyKey: string;
  payloadHash: string;
  reconciliationStatus: "PENDING";
  auditReference: string;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;

  const objectValue = value as Record<string, unknown>;
  return `{${Object.keys(objectValue)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(objectValue[key])}`)
    .join(",")}}`;
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function assertNonEmpty(name: string, value: string): void {
  if (!value || !value.trim()) throw new Error(`${name} is required`);
}

export function buildSandboxImportEnvelope(input: SandboxImportInput): CanonicalImportEnvelope {
  assertNonEmpty("tenantId", input.tenantId);
  assertNonEmpty("sourceRecordType", input.sourceRecordType);
  assertNonEmpty("sourceRecordId", input.sourceRecordId);
  assertNonEmpty("mappingRevision", input.mappingRevision);

  const connector = getSparePartsSourceConnector(input.sourceSystem);
  if (!connector) throw new Error("unknown source connector");
  if (connector.customerDataAllowed || connector.writeBackEnabled) {
    throw new Error("connector must remain fail-closed during sandbox import");
  }

  if (connector.domain === "security_device" && input.canonicalEntityType !== "device_event_metadata") {
    throw new Error("security-device input cannot enter accounting/business canonical entities");
  }

  if (input.classification !== "synthetic" && input.classification !== "test") {
    throw new Error("customer or production data is not allowed in sandbox import");
  }

  const payloadHash = sha256(stableStringify(input.payload));
  const identity = [
    input.tenantId,
    input.sourceSystem,
    input.sourceRecordType,
    input.sourceRecordId,
    input.sourceVersion ?? "",
    input.mappingRevision,
    payloadHash,
  ].join("|");

  const idempotencyKey = sha256(identity);
  const auditReference = `sandbox:${input.sourceSystem}:${idempotencyKey.slice(0, 20)}`;

  return {
    ...input,
    payloadHash,
    idempotencyKey,
    importedAt: new Date().toISOString(),
    reconciliationStatus: "PENDING",
    auditReference,
  };
}

export function detectReplay(
  candidate: CanonicalImportEnvelope,
  seenIdempotencyKeys: ReadonlySet<string>,
): boolean {
  return seenIdempotencyKeys.has(candidate.idempotencyKey);
}
