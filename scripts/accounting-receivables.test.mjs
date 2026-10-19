import assert from "node:assert/strict";
import test from "node:test";
import {
  normalizeReceivableAgingBucket,
  parseVerifiedReceivableAmount,
  summarizeReceivableAmounts,
} from "../shared/accounting-receivables.ts";

test("preserves verified zero and finite non-negative receivable amounts", () => {
  assert.equal(parseVerifiedReceivableAmount(0), 0);
  assert.equal(parseVerifiedReceivableAmount("0.00"), 0);
  assert.equal(parseVerifiedReceivableAmount("12500.75"), 12500.75);
});

test("keeps missing, malformed and negative receivable amounts unknown", () => {
  for (const value of [null, undefined, "", " ", true, false, {}, [], "1,000", "NaN", -1, "-1", Infinity]) {
    assert.equal(parseVerifiedReceivableAmount(value), null);
  }
});

test("keeps missing due dates in an explicit unknown aging bucket", () => {
  assert.equal(normalizeReceivableAgingBucket("unknown"), "unknown");
  assert.equal(normalizeReceivableAgingBucket(null), "unknown");
  assert.equal(normalizeReceivableAgingBucket("invented"), "unknown");
});

test("summarizes verified amounts without dropping the unknown-due-date bucket", () => {
  const result = summarizeReceivableAmounts([
    { outstandingAmount: "100.50", bucket: "current" },
    { outstandingAmount: "25.25", bucket: "unknown" },
    { outstandingAmount: 0, bucket: "1_30" },
  ]);
  assert.equal(result.totalOutstanding, 125.75);
  assert.equal(result.buckets.current, 100.5);
  assert.equal(result.buckets.unknown, 25.25);
  assert.equal(result.buckets["1_30"], 0);
  assert.equal(result.amountsComplete, true);
});

test("does not publish a complete total when any source amount is unverified", () => {
  const result = summarizeReceivableAmounts([
    { outstandingAmount: "10.00", bucket: "current" },
    { outstandingAmount: null, bucket: "31_60" },
  ]);
  assert.equal(result.totalOutstanding, null);
  assert.equal(result.buckets.current, 10);
  assert.equal(result.buckets["31_60"], null);
  assert.equal(result.amountsComplete, false);
});
