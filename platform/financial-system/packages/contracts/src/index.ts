export interface HealthResponse {
  readonly service: string;
  readonly status: "ok";
  readonly environment: "development" | "test" | "staging";
  readonly mode: "isolated";
  readonly externalIntegrationsEnabled: false;
}

export interface ReadinessResponse {
  readonly service: string;
  readonly status: "ready" | "not_ready";
  readonly environment: "development" | "test" | "staging";
  readonly checks: {
    readonly configuration: "ready";
    readonly database: "ready" | "unconfigured" | "unavailable";
  };
  readonly externalIntegrationsEnabled: false;
}

export interface CapabilityResponse {
  readonly service: string;
  readonly mode: "isolated";
  readonly modules: readonly string[];
  readonly outboundIntegrations: "disabled";
  readonly financialPosting: "domain-controlled" | "prohibited";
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
