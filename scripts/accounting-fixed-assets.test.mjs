import assert from "node:assert/strict";
import test from "node:test";
import {
  isExplicitFixedAssetAccount,
  parseVerifiedFixedAssetBalance,
} from "../shared/accounting-fixed-assets.ts";

test("accepts the canonical fixed-asset code and explicit categories", () => {
  assert.equal(isExplicitFixedAssetAccount({ code: "1210", category: null }), true);
  for (const category of ["fixed_asset", "FIXED_ASSETS", "non_current_asset", "أصل ثابت", "أصول ثابتة"]) {
    assert.equal(isExplicitFixedAssetAccount({ code: "9999", category }), true);
  }
});

test("does not infer fixed assets from an account name or generic asset category", () => {
  for (const account of [
    { code: "1200", category: null, name: "الأصول الثابتة" },
    { code: "9999", category: "asset", name: "معدات" },
    { code: null, category: true, name: "Fixed assets" },
  ]) assert.equal(isExplicitFixedAssetAccount(account), false);
});

test("preserves real zero and parses finite posted-ledger balances", () => {
  assert.equal(parseVerifiedFixedAssetBalance(0), 0);
  assert.equal(parseVerifiedFixedAssetBalance("0.00"), 0);
  assert.equal(parseVerifiedFixedAssetBalance("150000.25"), 150000.25);
  assert.equal(parseVerifiedFixedAssetBalance("-2500.00"), -2500);
});

test("keeps missing, blank, boolean and malformed balances unknown", () => {
  for (const value of [null, undefined, "", " ", true, false, {}, [], "1,000", "NaN", Infinity]) {
    assert.equal(parseVerifiedFixedAssetBalance(value), null);
  }
});
