export type DataClassification = "S0" | "S1" | "S2" | "S3";
export type ProposalStatus = "proposed" | "reviewed" | "approved" | "rejected" | "applied";
export type ModelRoute = "none" | "local" | "cloud";

export type JsonValue =
  | null
  | boolean
  | number
  | string
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

export interface ProposalInput {
  readonly id: string;
  readonly tenantId: string;
  readonly legalEntityId: string;
  readonly branchId?: string;
  readonly proposalType: string;
  readonly payload: JsonValue;
  readonly dataClassification: DataClassification;
  readonly proposedBy: "ai_agent" | string;
  readonly proposedAt: string;
}

export interface AdvisoryProposal extends ProposalInput {
  readonly status: ProposalStatus;
  readonly reviewedBy?: string;
  readonly reviewedAt?: string;
  readonly approvedBy?: string;
  readonly approvedAt?: string;
  readonly rejectedBy?: string;
  readonly rejectedAt?: string;
  readonly rejectionReason?: string;
  readonly appliedBy?: string;
  readonly appliedAt?: string;
}

export interface ProposalScope {
  readonly tenantId: string;
  readonly legalEntityId: string;
  readonly branchId?: string;
}

export class AdvisoryRuleError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "AdvisoryRuleError";
  }
}

function requireText(value: string, code: string, message: string): void {
  if (value.trim().length === 0) throw new AdvisoryRuleError(code, message);
}

function timestamp(value: string, code: string, message: string): number {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) throw new AdvisoryRuleError(code, message);
  return parsed;
}

function deepFreeze(value: JsonValue, depth = 0): JsonValue {
  if (depth > 32) {
    throw new AdvisoryRuleError(
      "ADVISORY_PAYLOAD_TOO_DEEP",
      "Proposal payload nesting exceeds the reviewed limit"
    );
  }
  if (typeof value === "number" && !Number.isFinite(value)) {
    throw new AdvisoryRuleError(
      "ADVISORY_PAYLOAD_NUMBER_INVALID",
      "Proposal payload numbers must be finite"
    );
  }
  if (Array.isArray(value)) {
    return Object.freeze(value.map((item) => deepFreeze(item, depth + 1)));
  }
  if (value !== null && typeof value === "object") {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new AdvisoryRuleError(
        "ADVISORY_PAYLOAD_OBJECT_INVALID",
        "Proposal payload must contain plain JSON objects"
      );
    }
    const entries = Object.entries(value);
    if (entries.some(([key]) =>
      key === "__proto__" || key === "prototype" || key === "constructor"
    )) {
      throw new AdvisoryRuleError(
        "ADVISORY_PAYLOAD_KEY_PROHIBITED",
        "Proposal payload contains a prohibited object key"
      );
    }
    return Object.freeze(
      Object.fromEntries(
        entries.map(([key, item]) => [key, deepFreeze(item, depth + 1)])
      )
    );
  }
  return value;
}

function freezeProposal(proposal: AdvisoryProposal): AdvisoryProposal {
  return Object.freeze({ ...proposal, payload: deepFreeze(proposal.payload) });
}

function requireHuman(actorId: string): void {
  requireText(actorId, "ADVISORY_ACTOR_REQUIRED", "A human actor is required");
  if (actorId === "ai_agent") {
    throw new AdvisoryRuleError(
      "ADVISORY_HUMAN_REQUIRED",
      "The advisory agent cannot review, approve, reject, or apply a proposal"
    );
  }
}

export function chooseModelRoute(
  classification: DataClassification,
  cloudModelEnabled: boolean,
  localModelEnabled: boolean
): ModelRoute {
  if (classification === "S2" || classification === "S3") {
    return localModelEnabled ? "local" : "none";
  }
  if (cloudModelEnabled) return "cloud";
  return localModelEnabled ? "local" : "none";
}

export function createProposal(input: ProposalInput): AdvisoryProposal {
  requireText(input.id, "ADVISORY_ID_REQUIRED", "Proposal id is required");
  requireText(input.tenantId, "ADVISORY_TENANT_REQUIRED", "Proposal tenant is required");
  requireText(
    input.legalEntityId,
    "ADVISORY_ENTITY_REQUIRED",
    "Proposal legal entity is required"
  );
  requireText(
    input.proposalType,
    "ADVISORY_TYPE_REQUIRED",
    "Proposal type is required"
  );
  requireText(
    input.proposedBy,
    "ADVISORY_PROPOSER_REQUIRED",
    "Proposal origin is required"
  );
  timestamp(
    input.proposedAt,
    "ADVISORY_PROPOSED_AT_INVALID",
    "Proposal time must be a valid timestamp"
  );
  return freezeProposal({ ...input, status: "proposed" });
}

export function proposalInScope(
  proposal: AdvisoryProposal,
  scope: ProposalScope
): boolean {
  return (
    proposal.tenantId === scope.tenantId &&
    proposal.legalEntityId === scope.legalEntityId &&
    (proposal.branchId ?? "") === (scope.branchId ?? "")
  );
}

export function reviewProposal(
  proposal: AdvisoryProposal,
  reviewerId: string,
  reviewedAt: string
): AdvisoryProposal {
  requireHuman(reviewerId);
  const reviewTime = timestamp(
    reviewedAt,
    "ADVISORY_REVIEWED_AT_INVALID",
    "Review time must be a valid timestamp"
  );
  if (reviewTime < timestamp(
    proposal.proposedAt,
    "ADVISORY_PROPOSED_AT_INVALID",
    "Proposal time must be a valid timestamp"
  )) {
    throw new AdvisoryRuleError(
      "ADVISORY_REVIEW_BEFORE_PROPOSAL",
      "Review cannot occur before the proposal"
    );
  }
  if (proposal.status !== "proposed") {
    throw new AdvisoryRuleError(
      "ADVISORY_NOT_PROPOSED",
      "Only a proposed item may be reviewed"
    );
  }
  if (proposal.proposedBy === reviewerId) {
    throw new AdvisoryRuleError(
      "ADVISORY_SELF_REVIEW_PROHIBITED",
      "The human proposer cannot review the same proposal"
    );
  }
  return freezeProposal({
    ...proposal,
    status: "reviewed",
    reviewedBy: reviewerId,
    reviewedAt
  });
}

export function approveProposal(
  proposal: AdvisoryProposal,
  approverId: string,
  approvedAt: string
): AdvisoryProposal {
  requireHuman(approverId);
  const approvalTime = timestamp(
    approvedAt,
    "ADVISORY_APPROVED_AT_INVALID",
    "Approval time must be a valid timestamp"
  );
  if (proposal.status !== "reviewed") {
    throw new AdvisoryRuleError(
      "ADVISORY_NOT_REVIEWED",
      "Only a reviewed proposal may be approved"
    );
  }
  if (proposal.proposedBy === approverId) {
    throw new AdvisoryRuleError(
      "ADVISORY_SELF_APPROVAL_PROHIBITED",
      "The proposer cannot approve the same proposal"
    );
  }
  if (proposal.reviewedBy === approverId) {
    throw new AdvisoryRuleError(
      "ADVISORY_REVIEWER_CANNOT_APPROVE",
      "The reviewer cannot approve the same proposal"
    );
  }
  if (!proposal.reviewedAt || approvalTime < timestamp(
    proposal.reviewedAt,
    "ADVISORY_REVIEWED_AT_INVALID",
    "Review time must be a valid timestamp"
  )) {
    throw new AdvisoryRuleError(
      "ADVISORY_APPROVAL_BEFORE_REVIEW",
      "Approval cannot occur before review"
    );
  }
  return freezeProposal({
    ...proposal,
    status: "approved",
    approvedBy: approverId,
    approvedAt
  });
}

export function rejectProposal(
  proposal: AdvisoryProposal,
  actorId: string,
  rejectedAt: string,
  reason: string
): AdvisoryProposal {
  requireHuman(actorId);
  const rejectionTime = timestamp(
    rejectedAt,
    "ADVISORY_REJECTED_AT_INVALID",
    "Rejection time must be a valid timestamp"
  );
  requireText(
    reason,
    "ADVISORY_REJECTION_REASON_REQUIRED",
    "Proposal rejection requires a reason"
  );
  if (proposal.status !== "proposed" && proposal.status !== "reviewed") {
    throw new AdvisoryRuleError(
      "ADVISORY_REJECTION_NOT_ALLOWED",
      "Only a proposed or reviewed item may be rejected"
    );
  }
  const lowerBound = proposal.reviewedAt ?? proposal.proposedAt;
  if (rejectionTime < timestamp(
    lowerBound,
    "ADVISORY_LIFECYCLE_TIME_INVALID",
    "Proposal lifecycle time must be valid"
  )) {
    throw new AdvisoryRuleError(
      "ADVISORY_REJECTION_TIME_INVALID",
      "Rejection cannot precede the current proposal stage"
    );
  }
  return freezeProposal({
    ...proposal,
    status: "rejected",
    rejectedBy: actorId,
    rejectedAt,
    rejectionReason: reason
  });
}

export function applyProposal(
  proposal: AdvisoryProposal,
  actorId: string,
  appliedAt: string
): AdvisoryProposal {
  requireHuman(actorId);
  const applicationTime = timestamp(
    appliedAt,
    "ADVISORY_APPLIED_AT_INVALID",
    "Application time must be a valid timestamp"
  );
  if (proposal.status !== "approved" || !proposal.approvedBy) {
    throw new AdvisoryRuleError(
      "ADVISORY_NOT_APPROVED",
      "A proposal requires recorded human approval before application"
    );
  }
  if (proposal.proposedBy === actorId) {
    throw new AdvisoryRuleError(
      "ADVISORY_PROPOSER_CANNOT_APPLY",
      "The proposer cannot apply the same proposal"
    );
  }
  if (proposal.reviewedBy === actorId) {
    throw new AdvisoryRuleError(
      "ADVISORY_REVIEWER_CANNOT_APPLY",
      "The reviewer cannot apply the same proposal"
    );
  }
  if (proposal.approvedBy === actorId) {
    throw new AdvisoryRuleError(
      "ADVISORY_APPROVER_CANNOT_APPLY",
      "The approver cannot apply the same proposal"
    );
  }
  if (!proposal.approvedAt || applicationTime < timestamp(
    proposal.approvedAt,
    "ADVISORY_APPROVED_AT_INVALID",
    "Approval time must be a valid timestamp"
  )) {
    throw new AdvisoryRuleError(
      "ADVISORY_APPLICATION_BEFORE_APPROVAL",
      "Application cannot occur before approval"
    );
  }
  return freezeProposal({
    ...proposal,
    status: "applied",
    appliedBy: actorId,
    appliedAt
  });
}
