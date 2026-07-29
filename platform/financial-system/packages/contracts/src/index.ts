export interface HealthResponse {
  readonly service: string;
  readonly status: "foundation-only";
  readonly externalIntegrationsEnabled: false;
}

export interface TenantContext {
  readonly tenantId: string;
  readonly branchId?: string;
  readonly actorId: string;
}

export interface FinancialContext {
  readonly tenantId: string;
  readonly legalEntityId: string;
  readonly branchId?: string;
  readonly actorId: string;
  readonly sessionId: string;
  readonly requestId: string;
  readonly correlationId: string;
}

export interface IdempotencyMetadata {
  readonly idempotencyKey: string;
  readonly requestHash: string;
  readonly sourceSystem: string;
  readonly sourceReference: string;
  readonly receivedAt: string;
}

export type FinancialDocumentType =
  | "invoice"
  | "receipt"
  | "contract"
  | "purchase_order"
  | "service_request"
  | "delivery_proof"
  | "bank_statement"
  | "attachment";

export type FinancialLifecycleStatus =
  | "draft"
  | "submitted"
  | "under_review"
  | "approved"
  | "posted"
  | "reversed"
  | "rejected"
  | "cancelled_systematically";

export interface FinancialEvidenceReference {
  readonly evidenceId: string;
  readonly documentType: FinancialDocumentType;
  readonly contentSha256: string;
  readonly version: number;
}

export interface FinancialCommandEnvelope<TPayload> {
  readonly version: "v1";
  readonly context: FinancialContext;
  readonly idempotency: IdempotencyMetadata;
  readonly payload: TPayload;
}
