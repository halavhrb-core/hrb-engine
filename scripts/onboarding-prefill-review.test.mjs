import assert from "node:assert/strict";
import test from "node:test";
import { PrefillReviewTransitionError, resolvePrefillReviewTransition } from "../server/onboarding/prefillReview.ts";

test("approves an item draft once and reuses the same terminal decision", () => {
  assert.deepEqual(resolvePrefillReviewTransition("PREFILL_PENDING_CONFIRMATION", "APPROVE", true), {
    nextStatus: "CONFIRMED", reused: false,
  });
  assert.deepEqual(resolvePrefillReviewTransition("CONFIRMED", "APPROVE", true), {
    nextStatus: "CONFIRMED", reused: true,
  });
});

test("rejects once and reuses a repeated rejection", () => {
  assert.deepEqual(resolvePrefillReviewTransition("PREFILLED", "REJECT", true), {
    nextStatus: "REJECTED", reused: false,
  });
  assert.deepEqual(resolvePrefillReviewTransition("REJECTED", "REJECT", true), {
    nextStatus: "REJECTED", reused: true,
  });
});

test("does not approve evidence that has no item draft", () => {
  assert.throws(
    () => resolvePrefillReviewTransition("PREFILL_PENDING_CONFIRMATION", "APPROVE", false),
    error => error instanceof PrefillReviewTransitionError && error.code === "ITEM_DRAFT_REQUIRED",
  );
});

test("rejects opposite terminal decisions and source-pending reviews", () => {
  assert.throws(
    () => resolvePrefillReviewTransition("REJECTED", "APPROVE", true),
    error => error instanceof PrefillReviewTransitionError && error.code === "PREFILL_REVIEW_CONFLICT",
  );
  assert.throws(
    () => resolvePrefillReviewTransition("SOURCE_PENDING", "REJECT", true),
    error => error instanceof PrefillReviewTransitionError && error.code === "PREFILL_NOT_READY",
  );
});
