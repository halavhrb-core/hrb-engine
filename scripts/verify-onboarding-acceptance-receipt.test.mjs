import assert from "node:assert/strict";
import test from "node:test";
import { validateAcceptanceReceipt } from "./verify-onboarding-acceptance-receipt.mjs";

const SHA = "0123456789abcdef0123456789abcdef01234567";
const commands = [
  ["pnpm", "test:onboarding-config"],
  ["pnpm", "check:onboarding"],
  ["pnpm", "test:onboarding"],
  ["pnpm", "build:onboarding"],
  [process.execPath, "scripts/verify-onboarding-acceptance-manifest.mjs", SHA],
];
const ids = ["configuration", "typecheck", "application", "build", "manifest"];

function validReceipt(failureIndex = -1) {
  return {
    schemaVersion: 1,
    scope: "REGISTRATION_AND_INITIAL_SETUP",
    sourceSha: SHA,
    startedAt: "2026-10-22T00:00:00.000Z",
    completedAt: "2026-10-22T00:01:00.000Z",
    status: failureIndex < 0 ? "SOURCE_GATES_PASSED_RUNTIME_ACCEPTANCE_PENDING" : "SOURCE_GATE_FAILED",
    failedGate: failureIndex < 0 ? null : ids[failureIndex],
    accepted: false,
    deployed: false,
    customerDataUsed: false,
    gates: ids.map((id, index) => {
      const status = failureIndex < 0 || index < failureIndex ? "PASS" : index === failureIndex ? "FAIL" : "NOT_RUN";
      return {
        id,
        command: commands[index],
        status,
        exitCode: status === "PASS" ? 0 : status === "FAIL" ? 2 : null,
        signal: null,
        error: status === "FAIL" ? "NON_ZERO_EXIT" : null,
      };
    }),
  };
}

test("accepts an all-source-gates-pass receipt without claiming runtime acceptance", () => {
  assert.equal(validateAcceptanceReceipt(validReceipt(), SHA).accepted, false);
});

for (let index = 0; index < ids.length; index += 1) {
  test(`accepts a fail-fast receipt stopped at ${ids[index]}`, () => {
    assert.equal(validateAcceptanceReceipt(validReceipt(index), SHA).failedGate, ids[index]);
  });
}

for (const [name, mutate, expected] of [
  ["source SHA drift", value => { value.sourceSha = "f".repeat(40); }, "SOURCE_SHA_MISMATCH"],
  ["unsupported acceptance claim", value => { value.accepted = true; }, "UNSUPPORTED_SUCCESS_CLAIM"],
  ["root output field", value => { value.stdout = "not allowed"; }, "ROOT_SHAPE_INVALID"],
  ["gate output field", value => { value.gates[0].stderr = "not allowed"; }, "GATE_SHAPE_INVALID"],
  ["gate reordering", value => { [value.gates[0], value.gates[1]] = [value.gates[1], value.gates[0]]; }, "GATE_ORDER_INVALID"],
  ["command mutation", value => { value.gates[0].command = ["pnpm", "test"]; }, "GATE_COMMAND_INVALID"],
  ["pass after failure", value => { value.gates[3].status = "PASS"; value.gates[3].exitCode = 0; }, "PASS_STATE_INVALID"],
  ["second failure", value => { value.gates[3].status = "FAIL"; value.gates[3].exitCode = 2; value.gates[3].error = "NON_ZERO_EXIT"; }, "FAILURE_STATE_INVALID"],
  ["not-run execution evidence", value => { value.gates[4].exitCode = 0; }, "NOT_RUN_STATE_INVALID"],
  ["failed gate summary drift", value => { value.failedGate = "build"; }, "FAILURE_SUMMARY_INVALID"],
  ["backwards timestamps", value => { value.completedAt = "2026-10-21T23:59:00.000Z"; }, "TIME_ORDER_INVALID"],
]) {
  test(`rejects ${name}`, () => {
    const receipt = validReceipt(name.includes("failure") || name.includes("not-run") || name.includes("failed") || name.includes("pass after") || name.includes("second") ? 2 : -1);
    mutate(receipt);
    assert.throws(() => validateAcceptanceReceipt(receipt, SHA), new RegExp(expected));
  });
}
