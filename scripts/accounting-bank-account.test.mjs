import assert from "node:assert/strict";
import test from "node:test";
import {
  isExplicitCashBankCategory,
  parseVerifiedAccountingBalance,
} from "../shared/accounting-bank-account.ts";

test("accepts only explicit Arabic and English bank or cash categories", () => {
  for (const value of ["bank", "BANKS", "cash", "cashbox", "بنك", "بنوك", "نقدية", "صندوق", "صناديق"]) {
    assert.equal(isExplicitCashBankCategory(value), true);
  }
});

test("does not infer a bank account from a name or a generic asset category", () => {
  for (const value of [null, "", "current assets", "أصول متداولة", "مصروفات", true]) {
    assert.equal(isExplicitCashBankCategory(value), false);
  }
});

test("preserves a verified zero and parses finite PostgreSQL numeric strings", () => {
  assert.equal(parseVerifiedAccountingBalance(0), 0);
  assert.equal(parseVerifiedAccountingBalance("0.00"), 0);
  assert.equal(parseVerifiedAccountingBalance("1234.50"), 1234.5);
  assert.equal(parseVerifiedAccountingBalance("-25.10"), -25.1);
});

test("never coerces missing, blank, boolean or malformed values to zero", () => {
  for (const value of [null, undefined, "", " ", true, false, {}, [], "1,000", "NaN", Infinity]) {
    assert.equal(parseVerifiedAccountingBalance(value), null);
  }
});
