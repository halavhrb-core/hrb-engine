import assert from "node:assert/strict";
import test from "node:test";
import { validateSchedulerRuntimeReceipt } from "./verify-scheduler-runtime-receipt.mjs";

const NOW = Date.parse("2026-10-17T21:02:00.000Z");
const SHA = "a".repeat(40);

function timer(unit, service, suffix) {
  return {
    unit,
    service,
    loaded: true,
    unitFileState: "enabled",
    activeState: "active",
    persistent: true,
    timerUnitSha256: suffix.repeat(64),
    serviceUnitSha256: String(Number(suffix) + 1).repeat(64),
    serviceResult: "success",
    serviceExecMainStatus: 0,
    lastTriggerAt: "2026-10-17T21:00:00.000Z",
    nextTriggerAt: "2026-10-17T21:05:00.000Z",
    stateFileSha256: String(Number(suffix) + 2).repeat(64),
  };
}

function fixture() {
  return {
    schemaVersion: 1,
    source: "HRB705_SCHEDULER_RUNTIME_PROBE",
    candidateSha: SHA,
    hostIdSha256: "b".repeat(64),
    preRestartBootIdSha256: "c".repeat(64),
    postRestartBootIdSha256: "d".repeat(64),
    restartKind: "HOST_REBOOT",
    restartAt: "2026-10-17T20:58:00.000Z",
    observedAt: "2026-10-17T21:01:00.000Z",
    timers: [
      timer("hrb-coordinator.timer", "hrb-coordinator.service", "1"),
      timer("hrb-platform-maintenance.timer", "hrb-platform-maintenance.service", "4"),
    ],
    catchUp: {
      missedDueAt: "2026-10-17T20:55:00.000Z",
      startedAt: "2026-10-17T20:58:10.000Z",
      completedAt: "2026-10-17T20:58:12.000Z",
      dispatchCount: 1,
      duplicateDispatchCount: 0,
      overlapDetected: false,
      stateContinuity: true,
      evidenceDigestSha256: "f".repeat(64),
    },
  };
}

test("accepts an exact-SHA live restart and single catch-up receipt", () => {
  assert.deepEqual(validateSchedulerRuntimeReceipt(fixture(), { nowMs: NOW }), {
    status: "PASS",
    candidateSha: SHA,
    observedAt: "2026-10-17T21:01:00.000Z",
    restartKind: "HOST_REBOOT",
    timerCount: 2,
    catchUpDispatchCount: 1,
    duplicateDispatchCount: 0,
    overlapDetected: false,
    stateContinuity: true,
  });
});

test("rejects stale receipts", () => {
  const receipt = fixture();
  receipt.observedAt = "2026-10-15T21:01:00.000Z";
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, { nowMs: NOW }), /OBSERVED_AT_STALE/);
});

test("rejects unbound candidates and hosts", () => {
  const receipt = fixture();
  receipt.candidateSha = "manual";
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, { nowMs: NOW }), /CANDIDATE_SHA_INVALID/);
  receipt.candidateSha = SHA;
  receipt.hostIdSha256 = "";
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, { nowMs: NOW }), /HOST_ID_INVALID/);
});

test("rejects missing or duplicated timers", () => {
  const receipt = fixture();
  receipt.timers.pop();
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, { nowMs: NOW }), /TIMER_SET_INCOMPLETE/);
  receipt.timers.push(receipt.timers[0]);
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, { nowMs: NOW }), /TIMER_DUPLICATE/);
});

test("rejects inactive, disabled or failed services", () => {
  const receipt = fixture();
  receipt.timers[0].activeState = "inactive";
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, { nowMs: NOW }), /TIMER_NOT_ACTIVE/);
  receipt.timers[0].activeState = "active";
  receipt.timers[0].serviceResult = "failed";
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, { nowMs: NOW }), /SERVICE_RESULT_NOT_SUCCESS/);
});

test("rejects missing installed-unit or state digests", () => {
  const receipt = fixture();
  receipt.timers[0].timerUnitSha256 = "";
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, { nowMs: NOW }), /TIMER_UNIT_DIGEST_INVALID/);
});

test("rejects a reboot claim when the boot identity did not change", () => {
  const receipt = fixture();
  receipt.postRestartBootIdSha256 = receipt.preRestartBootIdSha256;
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, { nowMs: NOW }), /HOST_REBOOT_ID_UNCHANGED/);
});

test("rejects zero or duplicate catch-up dispatch", () => {
  const receipt = fixture();
  receipt.catchUp.dispatchCount = 0;
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, { nowMs: NOW }), /CATCH_UP_DISPATCH_COUNT_INVALID/);
  receipt.catchUp.dispatchCount = 1;
  receipt.catchUp.duplicateDispatchCount = 1;
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, { nowMs: NOW }), /CATCH_UP_DUPLICATE_DETECTED/);
});

test("rejects overlap and lost durable state", () => {
  const receipt = fixture();
  receipt.catchUp.overlapDetected = true;
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, { nowMs: NOW }), /SCHEDULER_OVERLAP_DETECTED/);
  receipt.catchUp.overlapDetected = false;
  receipt.catchUp.stateContinuity = false;
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, { nowMs: NOW }), /SCHEDULER_STATE_CONTINUITY_FAILED/);
});

test("rejects raw host or credential fields", () => {
  const receipt = fixture();
  receipt.hostname = "hrb705";
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, { nowMs: NOW }), /SENSITIVE_HOST_FIELD_FORBIDDEN/);
});
