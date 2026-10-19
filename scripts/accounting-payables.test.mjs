import assert from "node:assert/strict";
import test from "node:test";
import {
  parseVerifiedCurrency,
  parseVerifiedPayableAmount,
} from "../shared/accounting-payables.ts";

test("preserves zero and parses finite PostgreSQL numeric payable amounts", () => {
  assert.equal(parseVerifiedPayableAmount(0), 0);
  assert.equal(parseVerifiedPayableAmount("0.00"), 0);
  assert.equal(parseVerifiedPayableAmount("1234.50"), 1234.5);
});

test("rejects missing, negative, boolean and malformed payable amounts", () => {
  for (const value of [null, undefined, "", " ", -1, "-1", true, false, {}, [], "1,000", "NaN", Infinity]) {
    assert.equal(parseVerifiedPayableAmount(value), null);
  }
});

test("normalizes explicit ISO-shaped currency codes", () => {
  assert.equal(parseVerifiedCurrency("sar"), "SAR");
  assert.equal(parseVerifiedCurrency(" USD "), "USD");
});

test("does not invent a currency when the source is missing or malformed", () => {
  for (const value of [null, undefined, "", "SR", "ريال", "USDD", 682, true]) {
    assert.equal(parseVerifiedCurrency(value), null);
  }
});
