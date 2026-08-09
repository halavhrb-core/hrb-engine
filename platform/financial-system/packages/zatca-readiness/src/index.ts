export type ZatcaMode = "disabled" | "simulation" | "production";
export type ZatcaGateReason =
  | "disabled"
  | "external_integrations_disabled"
  | "trust_not_granted"
  | "csid_reference_missing"
  | "enabled";

export interface ZatcaGateInput {
  readonly mode?: string;
  readonly externalIntegrationsEnabled?: string;
  readonly trustFlag?: string;
  readonly simulationCsidRef?: string;
  readonly productionCsidRef?: string;
}

export interface ZatcaGate {
  readonly enabled: boolean;
  readonly mode: ZatcaMode;
  readonly reason: ZatcaGateReason;
  readonly csidRef?: string;
}

export interface InvoiceChainInput {
  readonly tenantId: string;
  readonly icv: bigint;
  readonly pihBase64: string;
  readonly invoiceHashBase64: string;
  readonly previousIcv?: bigint;
}

export interface QrTlvField {
  readonly tag: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
  readonly value: string;
}

export class ZatcaReadinessError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "ZatcaReadinessError";
  }
}

function normalizedMode(value?: string): ZatcaMode {
  if (value === "simulation" || value === "production") return value;
  return "disabled";
}

function nonEmpty(value?: string): value is string {
  return value !== undefined && value.trim().length > 0;
}

export function resolveZatcaGate(input: ZatcaGateInput): ZatcaGate {
  const mode = normalizedMode(input.mode);
  if (mode === "disabled") {
    return Object.freeze({ enabled: false, mode, reason: "disabled" });
  }
  if (input.externalIntegrationsEnabled !== "true") {
    return Object.freeze({
      enabled: false,
      mode,
      reason: "external_integrations_disabled"
    });
  }
  if (input.trustFlag !== "1") {
    return Object.freeze({ enabled: false, mode, reason: "trust_not_granted" });
  }
  const csidRef =
    mode === "simulation" ? input.simulationCsidRef : input.productionCsidRef;
  if (!nonEmpty(csidRef)) {
    return Object.freeze({ enabled: false, mode, reason: "csid_reference_missing" });
  }
  return Object.freeze({ enabled: true, mode, reason: "enabled", csidRef });
}

function assertBase64Sha256(value: string, field: string): void {
  if (!/^[A-Za-z0-9+/]{43}=$/.test(value)) {
    throw new ZatcaReadinessError(
      "ZATCA_HASH_INVALID",
      `${field} must be a base64-encoded SHA-256 value`
    );
  }
}

export function assertInvoiceChain(input: InvoiceChainInput): void {
  if (input.tenantId.trim().length === 0) {
    throw new ZatcaReadinessError("ZATCA_TENANT_REQUIRED", "Invoice tenant is required");
  }
  if (input.icv <= 0n) {
    throw new ZatcaReadinessError("ZATCA_ICV_INVALID", "ICV must be positive");
  }
  if (input.previousIcv !== undefined && input.icv !== input.previousIcv + 1n) {
    throw new ZatcaReadinessError(
      "ZATCA_ICV_SEQUENCE_BROKEN",
      "ICV must increase by exactly one within a tenant sequence"
    );
  }
  assertBase64Sha256(input.pihBase64, "PIH");
  assertBase64Sha256(input.invoiceHashBase64, "Invoice hash");
}

export function encodeQrTlv(fields: readonly QrTlvField[]): Uint8Array {
  if (fields.length !== 9) {
    throw new ZatcaReadinessError(
      "ZATCA_QR_TAG_COUNT",
      "Phase-two QR payload requires exactly nine ordered tags"
    );
  }
  const encoder = new TextEncoder();
  const encoded = fields.map((field, index) => {
    if (field.tag !== index + 1) {
      throw new ZatcaReadinessError(
        "ZATCA_QR_TAG_ORDER",
        "QR tags must be unique and ordered from 1 through 9"
      );
    }
    const bytes = encoder.encode(field.value);
    if (bytes.length === 0 || bytes.length > 255) {
      throw new ZatcaReadinessError(
        "ZATCA_QR_VALUE_LENGTH",
        "Each QR TLV value must contain between 1 and 255 UTF-8 bytes"
      );
    }
    return { tag: field.tag, bytes };
  });
  const size = encoded.reduce((total, field) => total + 2 + field.bytes.length, 0);
  const output = new Uint8Array(size);
  let offset = 0;
  for (const field of encoded) {
    output[offset] = field.tag;
    output[offset + 1] = field.bytes.length;
    output.set(field.bytes, offset + 2);
    offset += 2 + field.bytes.length;
  }
  return output;
}
