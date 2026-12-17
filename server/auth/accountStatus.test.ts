import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isActiveAccountStatus } from "./accountStatus.ts";

describe("isActiveAccountStatus", () => {
  it("accepts only the exact active database state", () => {
    assert.equal(isActiveAccountStatus("active"), true);
  });

  it("rejects disabled, pending, malformed and missing states", () => {
    for (const status of [
      "disabled",
      "pending",
      "suspended",
      " active ",
      "ACTIVE",
      "",
      null,
      undefined,
    ]) {
      assert.equal(isActiveAccountStatus(status), false, String(status));
    }
  });
});
