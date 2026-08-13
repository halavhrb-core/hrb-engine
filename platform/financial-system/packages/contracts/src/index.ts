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
  readonly authenticatedAccounting: "configured" | "locked";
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

export interface AccountRecord {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly kind: "asset" | "liability" | "equity" | "revenue" | "expense";
  readonly normalBalance: "debit" | "credit";
  readonly isContra: boolean;
  readonly postingAllowed: boolean;
  readonly active: boolean;
  readonly parentAccountId?: string;
}

export interface JournalDraftLineInput {
  readonly accountId: string;
  readonly debitMinor: string;
  readonly creditMinor: string;
  readonly currency: string;
  readonly costCenterId?: string;
}

export type JournalDraftSourceInput =
  | {
      readonly kind: "document";
      readonly evidenceId: string;
      readonly sourceReference: string;
    }
  | {
      readonly kind: "manual" | "adjustment";
      readonly reason: string;
    };

export interface JournalDraftCommand {
  readonly periodId: string;
  readonly occurredOn: string;
  readonly description: string;
  readonly source: JournalDraftSourceInput;
  readonly lines: readonly JournalDraftLineInput[];
}

export interface JournalCommandResponse {
  readonly id: string;
  readonly status: "draft" | "submitted" | "approved" | "posted" | "rejected";
  readonly recordedAt?: string;
  readonly correlationId: string;
  readonly replayed: boolean;
}

export interface TrialBalanceRow {
  readonly accountId: string;
  readonly accountCode: string;
  readonly accountName: string;
  readonly currency: string;
  readonly debitMinor: string;
  readonly creditMinor: string;
  readonly balanceMinor: string;
}

export interface GeneralLedgerRow {
  readonly entryId: string;
  readonly occurredOn: string;
  readonly recordedAt: string;
  readonly description: string;
  readonly status: "posted" | "reversed";
  readonly currency: string;
  readonly debitMinor: string;
  readonly creditMinor: string;
  readonly runningBalanceMinor: string;
}
