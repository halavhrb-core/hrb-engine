import assert from "node:assert/strict";
import test from "node:test";
import {
  isExplicitTaxLiabilityAccount,
  parseVerifiedTaxLedgerBalance,
} from "../shared/accounting-tax-ledger.ts";

test("accepts the canonical VAT-payable code and explicit tax-liability categories", () => {
  assert.equal(isExplicitTaxLiabilityAccount({ code: "2120", category: null }), true);
  for (const category of ["vat_payable", "VAT_OUTPUT", "tax_liability", "ضريبة مستحقة", "ضريبة القيمة المضافة المستحقة"]) {
    assert.equal(isExplicitTaxLiabilityAccount({ code: "9999", category }), true);
  }
});

test("does not infer a tax account from its name or a generic liability category", () => {
  for (const account of [
    { code: "2100", category: null, name: "ضريبة القيمة المضافة" },
    { code: "9999", category: "liability", name: "VAT" },
    { code: null, category: true, name: "Tax" },
  ]) assert.equal(isExplicitTaxLiabilityAccount(account), false);
});

test("preserves real zero and parses finite posted tax-ledger balances", () => {
  assert.equal(parseVerifiedTaxLedgerBalance(0), 0);
  assert.equal(parseVerifiedTaxLedgerBalance("0.00"), 0);
  assert.equal(parseVerifiedTaxLedgerBalance("12500.75"), 12500.75);
  assert.equal(parseVerifiedTaxLedgerBalance("-250.00"), -250);
});

test("keeps missing, blank, boolean and malformed tax balances unknown", () => {
  for (const value of [null, undefined, "", " ", true, false, {}, [], "1,000", "NaN", Infinity]) {
    assert.equal(parseVerifiedTaxLedgerBalance(value), null);
  }
});
