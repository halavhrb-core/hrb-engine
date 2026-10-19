export const prefillReviewDecisions = ["APPROVE", "REJECT"] as const;

export type PrefillReviewDecision = typeof prefillReviewDecisions[number];

export class PrefillReviewTransitionError extends Error {
  readonly code: "ITEM_DRAFT_REQUIRED" | "PREFILL_REVIEW_CONFLICT" | "PREFILL_NOT_READY";

  constructor(code: "ITEM_DRAFT_REQUIRED" | "PREFILL_REVIEW_CONFLICT" | "PREFILL_NOT_READY") {
    super(code);
    this.name = "PrefillReviewTransitionError";
    this.code = code;
  }
}

export function resolvePrefillReviewTransition(
  currentStatus: string,
  decision: PrefillReviewDecision,
  hasItemDraft: boolean,
) {
  if (decision === "APPROVE" && !hasItemDraft) {
    throw new PrefillReviewTransitionError("ITEM_DRAFT_REQUIRED");
  }

  const requestedStatus = decision === "APPROVE" ? "CONFIRMED" : "REJECTED";
  if (currentStatus === requestedStatus) {
    return { nextStatus: requestedStatus, reused: true } as const;
  }
  if (currentStatus === "CONFIRMED" || currentStatus === "REJECTED") {
    throw new PrefillReviewTransitionError("PREFILL_REVIEW_CONFLICT");
  }
  if (!["PREFILL_PENDING_CONFIRMATION", "PREFILLED"].includes(currentStatus)) {
    throw new PrefillReviewTransitionError("PREFILL_NOT_READY");
  }
  return { nextStatus: requestedStatus, reused: false } as const;
}
