import assert from "node:assert/strict";
import test from "node:test";
import { toReviewSafePrefillReceipt } from "../server/onboarding/prefillReceipt.ts";

const row = {
  request_id: "11111111-1111-4111-8111-111111111111",
  identifier_type: "QR",
  status: "PREFILL_PENDING_CONFIRMATION",
  result_reference: null,
  item_draft: { displayName: "  صنف تجريبي  ", labelColor: "DARK_PINK" },
  created_at: "2026-10-19T18:00:00Z",
  confirmed_at: null,
  identifier_hash: "must-not-leave-server",
  identifier: "must-not-leave-server",
};

test("maps one exact receipt without raw identifier fields", () => {
  const receipt = toReviewSafePrefillReceipt(row);
  assert.deepEqual(receipt, {
    requestId: row.request_id,
    identifierType: "QR",
    status: "PREFILL_PENDING_CONFIRMATION",
    resultReference: null,
    itemDraft: { displayName: "صنف تجريبي", labelColor: "DARK_PINK" },
    createdAt: row.created_at,
    reviewedAt: null,
  });
  assert.equal(JSON.stringify(receipt).includes("must-not-leave-server"), false);
});

test("accepts a canonical item receipt after owner approval and creation", () => {
  const receipt = toReviewSafePrefillReceipt({
    ...row,
    status: "CONFIRMED",
    result_reference: "inventory-item:42",
    confirmed_at: "2026-10-19T18:05:00Z",
    item_draft: { displayName: "صنف أزرق", labelColor: "BLUE" },
  });
  assert.equal(receipt?.resultReference, "inventory-item:42");
  assert.equal(receipt?.itemDraft.labelColor, "BLUE");
});

test("fails closed for malformed identity, type, status or item evidence", () => {
  assert.equal(toReviewSafePrefillReceipt({ ...row, request_id: "not-a-uuid" }), null);
  assert.equal(toReviewSafePrefillReceipt({ ...row, identifier_type: "AZTEC" }), null);
  assert.equal(toReviewSafePrefillReceipt({ ...row, status: "UNKNOWN" }), null);
  assert.equal(toReviewSafePrefillReceipt({ ...row, item_draft: { displayName: "x", labelColor: "BLUE" } }), null);
  assert.equal(toReviewSafePrefillReceipt({ ...row, item_draft: { displayName: "صنف", labelColor: "GREEN" } }), null);
});

test("fails closed for malformed or cross-purpose result references", () => {
  assert.equal(toReviewSafePrefillReceipt({ ...row, result_reference: "inventory-item:0" }), null);
  assert.equal(toReviewSafePrefillReceipt({ ...row, result_reference: "movement:42" }), null);
  assert.equal(toReviewSafePrefillReceipt({ ...row, result_reference: 42 }), null);
});

test("accepts every current bounded prefill status without inventing completion", () => {
  for (const status of ["PREFILL_PENDING_CONFIRMATION", "SOURCE_PENDING", "PREFILLED", "CONFIRMED", "REJECTED"]) {
    assert.equal(toReviewSafePrefillReceipt({ ...row, status })?.status, status);
  }
});
