import assert from "node:assert/strict";
import test from "node:test";
import {
  AdvisoryRuleError,
  applyProposal,
  approveProposal,
  chooseModelRoute,
  createProposal,
  proposalInScope,
  rejectProposal,
  reviewProposal
} from "../../packages/advisory/dist/index.js";

function proposal(overrides = {}) {
  return createProposal({
    id: "proposal-1",
    tenantId: "tenant-a",
    legalEntityId: "entity-a",
    branchId: "branch-a",
    proposalType: "journal-draft",
    payload: { debitMinor: 1000, evidence: ["reference-only"] },
    dataClassification: "S2",
    proposedBy: "ai_agent",
    proposedAt: "2026-07-29T10:00:00.000Z",
    ...overrides
  });
}

test("sensitive classifications never route to a cloud model", () => {
  assert.equal(chooseModelRoute("S0", true, true), "cloud");
  assert.equal(chooseModelRoute("S1", false, true), "local");
  assert.equal(chooseModelRoute("S2", true, true), "local");
  assert.equal(chooseModelRoute("S3", true, false), "none");
});

test("advisory proposals require human review and approval before application", () => {
  const proposed = proposal();
  const reviewed = reviewProposal(proposed, "reviewer-1", "2026-07-29T10:01:00.000Z");
  const approved = approveProposal(reviewed, "approver-1", "2026-07-29T10:02:00.000Z");
  const applied = applyProposal(approved, "finance-manager-1", "2026-07-29T10:03:00.000Z");
  assert.equal(proposed.status, "proposed");
  assert.equal(reviewed.status, "reviewed");
  assert.equal(approved.status, "approved");
  assert.equal(applied.status, "applied");
  assert.equal(applied.approvedBy, "approver-1");
  assert.equal(Object.isFrozen(applied.payload), true);
});

test("the advisory agent cannot review, approve, reject, or apply", () => {
  const proposed = proposal();
  assert.throws(
    () => reviewProposal(proposed, "ai_agent", "2026-07-29T10:01:00.000Z"),
    (error) => error instanceof AdvisoryRuleError && error.code === "ADVISORY_HUMAN_REQUIRED"
  );
  assert.throws(
    () => applyProposal(proposed, "finance-manager-1", "2026-07-29T10:02:00.000Z"),
    (error) => error instanceof AdvisoryRuleError && error.code === "ADVISORY_NOT_APPROVED"
  );
});

test("human proposer cannot review or approve the same proposal", () => {
  const proposed = proposal({ proposedBy: "accountant-1" });
  assert.throws(
    () => reviewProposal(proposed, "accountant-1", "2026-07-29T10:01:00.000Z"),
    (error) => error instanceof AdvisoryRuleError &&
      error.code === "ADVISORY_SELF_REVIEW_PROHIBITED"
  );
  const reviewed = reviewProposal(proposed, "reviewer-1", "2026-07-29T10:01:00.000Z");
  assert.throws(
    () => approveProposal(reviewed, "accountant-1", "2026-07-29T10:02:00.000Z"),
    (error) => error instanceof AdvisoryRuleError &&
      error.code === "ADVISORY_SELF_APPROVAL_PROHIBITED"
  );
});

test("review, approval, and application remain independently attributable", () => {
  const reviewed = reviewProposal(
    proposal({ proposedBy: "accountant-1" }),
    "reviewer-1",
    "2026-07-29T10:01:00.000Z"
  );
  assert.throws(
    () => approveProposal(reviewed, "reviewer-1", "2026-07-29T10:02:00.000Z"),
    (error) => error instanceof AdvisoryRuleError &&
      error.code === "ADVISORY_REVIEWER_CANNOT_APPROVE"
  );
  const approved = approveProposal(
    reviewed,
    "approver-1",
    "2026-07-29T10:02:00.000Z"
  );
  assert.throws(
    () => applyProposal(approved, "accountant-1", "2026-07-29T10:03:00.000Z"),
    (error) => error instanceof AdvisoryRuleError &&
      error.code === "ADVISORY_PROPOSER_CANNOT_APPLY"
  );
  assert.throws(
    () => applyProposal(approved, "reviewer-1", "2026-07-29T10:03:00.000Z"),
    (error) => error instanceof AdvisoryRuleError &&
      error.code === "ADVISORY_REVIEWER_CANNOT_APPLY"
  );
  assert.throws(
    () => applyProposal(approved, "approver-1", "2026-07-29T10:03:00.000Z"),
    (error) => error instanceof AdvisoryRuleError &&
      error.code === "ADVISORY_APPROVER_CANNOT_APPLY"
  );
});

test("advisory lifecycle timestamps cannot move backwards", () => {
  const proposed = proposal();
  assert.throws(
    () => reviewProposal(proposed, "reviewer-1", "2026-07-29T09:59:00.000Z"),
    (error) => error instanceof AdvisoryRuleError &&
      error.code === "ADVISORY_REVIEW_BEFORE_PROPOSAL"
  );
  const reviewed = reviewProposal(proposed, "reviewer-1", "2026-07-29T10:01:00.000Z");
  assert.throws(
    () => approveProposal(reviewed, "approver-1", "2026-07-29T10:00:30.000Z"),
    (error) => error instanceof AdvisoryRuleError &&
      error.code === "ADVISORY_APPROVAL_BEFORE_REVIEW"
  );
});

test("rejection is terminal and records a human reason", () => {
  const rejected = rejectProposal(
    proposal(),
    "reviewer-1",
    "2026-07-29T10:01:00.000Z",
    "Evidence is insufficient"
  );
  assert.equal(rejected.status, "rejected");
  assert.equal(rejected.rejectionReason, "Evidence is insufficient");
  assert.throws(
    () => applyProposal(rejected, "finance-manager-1", "2026-07-29T10:02:00.000Z"),
    (error) => error instanceof AdvisoryRuleError && error.code === "ADVISORY_NOT_APPROVED"
  );
});

test("proposal scope matches tenant, legal entity, and branch exactly", () => {
  const value = proposal();
  assert.equal(proposalInScope(value, {
    tenantId: "tenant-a", legalEntityId: "entity-a", branchId: "branch-a"
  }), true);
  assert.equal(proposalInScope(value, {
    tenantId: "tenant-a", legalEntityId: "entity-a", branchId: "branch-b"
  }), false);
});

test("proposal payload accepts JSON only and rejects non-finite numbers", () => {
  assert.throws(
    () => proposal({ payload: { amount: Number.NaN } }),
    (error) => error instanceof AdvisoryRuleError &&
      error.code === "ADVISORY_PAYLOAD_NUMBER_INVALID"
  );
  assert.throws(
    () => proposal({ payload: new Date("2026-07-29T10:00:00.000Z") }),
    (error) => error instanceof AdvisoryRuleError &&
      error.code === "ADVISORY_PAYLOAD_OBJECT_INVALID"
  );
});
