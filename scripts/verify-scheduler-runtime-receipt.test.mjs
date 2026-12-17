import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { schedulerEvidenceSha256, validateSchedulerRuntimeReceipt } from "./verify-scheduler-runtime-receipt.mjs";

const NOW = Date.parse("2026-10-17T21:02:00.000Z");
const SHA = "a".repeat(40);
const SCRIPT = fileURLToPath(new URL("./verify-scheduler-runtime-receipt.mjs", import.meta.url));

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
    lastTriggerAt: suffix === "1" ? "2026-10-17T20:58:10.000Z" : "2026-10-17T21:00:00.000Z",
    nextTriggerAt: "2026-10-18T06:00:00.000Z",
    stateFileSha256: String(Number(suffix) + 2).repeat(64),
  };
}

function fixture() {
  const receipt = {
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
      timerUnit: "hrb-coordinator.timer",
      service: "hrb-coordinator.service",
      missedDueAt: "2026-10-17T06:00:00.000Z",
      startedAt: "2026-10-17T20:58:10.000Z",
      completedAt: "2026-10-17T20:58:12.000Z",
      dispatchCount: 1,
      duplicateDispatchCount: 0,
      overlapDetected: false,
      stateContinuity: true,
      preRestartStateFileSha256: "3".repeat(64),
      postRestartStateFileSha256: "3".repeat(64),
      evidenceDigestSha256: "",
    },
  };
  receipt.catchUp.evidenceDigestSha256 = schedulerEvidenceSha256(receipt);
  return receipt;
}

function options(receipt = fixture()) {
  return {
    nowMs: NOW,
    expectedCandidateSha: receipt.candidateSha,
    expectedHostIdSha256: receipt.hostIdSha256,
    expectedCatchUpEvidenceSha256: receipt.catchUp.evidenceDigestSha256,
    expectedUnitDigests: Object.fromEntries(receipt.timers.map(timer => [timer.unit, {
      timerUnitSha256: timer.timerUnitSha256,
      serviceUnitSha256: timer.serviceUnitSha256,
    }])),
  };
}

function cliEnv(receipt = fixture()) {
  return {
    ...process.env,
    EXPECTED_CANDIDATE_SHA: receipt.candidateSha,
    EXPECTED_HOST_ID_SHA256: receipt.hostIdSha256,
    EXPECTED_CATCH_UP_EVIDENCE_SHA256: receipt.catchUp.evidenceDigestSha256,
    EXPECTED_COORDINATOR_TIMER_SHA256: receipt.timers[0].timerUnitSha256,
    EXPECTED_COORDINATOR_SERVICE_SHA256: receipt.timers[0].serviceUnitSha256,
    EXPECTED_MAINTENANCE_TIMER_SHA256: receipt.timers[1].timerUnitSha256,
    EXPECTED_MAINTENANCE_SERVICE_SHA256: receipt.timers[1].serviceUnitSha256,
  };
}

function receiptFile(receipt = fixture()) {
  const dir = mkdtempSync(path.join(tmpdir(), "hrb-scheduler-receipt-"));
  const file = path.join(dir, "receipt.json");
  writeFileSync(file, JSON.stringify(receipt));
  return file;
}

function freshCliFixture() {
  const receipt = fixture();
  const now = Date.now();
  receipt.observedAt = new Date(now - 60_000).toISOString();
  receipt.restartAt = new Date(now - 180_000).toISOString();
  const due = new Date(receipt.restartAt);
  due.setUTCHours(6, 0, 0, 0);
  if (due >= new Date(receipt.restartAt)) due.setUTCDate(due.getUTCDate() - 1);
  receipt.catchUp.missedDueAt = due.toISOString();
  const next = new Date(receipt.observedAt);
  next.setUTCHours(6, 0, 0, 0);
  if (next <= new Date(receipt.observedAt)) next.setUTCDate(next.getUTCDate() + 1);
  receipt.catchUp.startedAt = new Date(now - 170_000).toISOString();
  receipt.catchUp.completedAt = new Date(now - 160_000).toISOString();
  for (const timer of receipt.timers) {
    timer.lastTriggerAt = new Date(now - 120_000).toISOString();
    timer.nextTriggerAt = next.toISOString();
  }
  receipt.timers[0].lastTriggerAt = receipt.catchUp.startedAt;
  receipt.catchUp.evidenceDigestSha256 = schedulerEvidenceSha256(receipt);
  return receipt;
}

test("accepts an independently bound exact-SHA live restart and single catch-up receipt", () => {
  const receipt = fixture();
  assert.equal(validateSchedulerRuntimeReceipt(receipt, options(receipt)).status, "PASS");
});

test("rejects a five-minute schedule and a stale daily activation", () => {
  for (const missedDueAt of ["2026-10-17T20:55:00.000Z", "2026-10-16T06:00:00.000Z"]) {
    const receipt = fixture();
    receipt.catchUp.missedDueAt = missedDueAt;
    receipt.catchUp.evidenceDigestSha256 = schedulerEvidenceSha256(receipt);
    assert.throws(() => validateSchedulerRuntimeReceipt(receipt, options(receipt)), /MISSED_DUE_OUTSIDE_LATEST_INTERVAL/);
  }
  for (const index of [0, 1]) {
    const receipt = fixture();
    receipt.timers[index].nextTriggerAt = "2026-10-17T21:05:00.000Z";
    receipt.catchUp.evidenceDigestSha256 = schedulerEvidenceSha256(receipt);
    assert.throws(() => validateSchedulerRuntimeReceipt(receipt, options(receipt)), /NEXT_TRIGGER_OFF_SCHEDULE/);
  }
});

test("before 09:00 Riyadh the latest missed daily activation was yesterday", () => {
  const receipt = fixture();
  receipt.restartAt = "2026-10-17T05:55:00.000Z";
  receipt.observedAt = "2026-10-17T05:59:00.000Z";
  receipt.catchUp.missedDueAt = "2026-10-16T06:00:00.000Z";
  receipt.catchUp.startedAt = "2026-10-17T05:55:10.000Z";
  receipt.catchUp.completedAt = "2026-10-17T05:55:12.000Z";
  for (const timer of receipt.timers) {
    timer.lastTriggerAt = receipt.catchUp.startedAt;
    timer.nextTriggerAt = "2026-10-17T06:00:00.000Z";
  }
  receipt.catchUp.evidenceDigestSha256 = schedulerEvidenceSha256(receipt);
  assert.equal(validateSchedulerRuntimeReceipt(receipt, options(receipt)).status, "PASS");
});

test("daily activation does not relax the five-minute catch-up gates", () => {
  const receipt = fixture();
  receipt.observedAt = "2026-10-17T21:04:10.000Z";
  receipt.catchUp.startedAt = "2026-10-17T21:03:01.000Z";
  receipt.catchUp.completedAt = "2026-10-17T21:04:00.000Z";
  receipt.timers[0].lastTriggerAt = receipt.catchUp.startedAt;
  const opts = { ...options(), nowMs: Date.parse(receipt.observedAt) };
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, opts), /CATCH_UP_START_DELAY_EXCEEDED/);
  receipt.catchUp.startedAt = receipt.timers[0].lastTriggerAt = "2026-10-17T20:58:20.000Z";
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, opts), /CATCH_UP_DURATION_EXCEEDED/);
});

test("rejects stale receipts", () => {
  const receipt = fixture(); receipt.observedAt = "2026-10-15T21:01:00.000Z";
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, options()), /OBSERVED_AT_STALE/);
});

test("rejects an old restart event hidden behind a fresh observation", () => {
  const receipt = fixture();
  receipt.restartAt = "2026-10-17T20:00:00.000Z";
  receipt.catchUp.missedDueAt = "2026-10-17T19:55:00.000Z";
  receipt.catchUp.startedAt = "2026-10-17T20:00:10.000Z";
  receipt.catchUp.completedAt = "2026-10-17T20:00:12.000Z";
  receipt.timers[0].lastTriggerAt = receipt.catchUp.startedAt;
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, options()), /RESTART_EVENT_STALE/);
});

test("rejects malformed candidates and hosts", () => {
  const receipt = fixture(); receipt.candidateSha = "manual";
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, options()), /CANDIDATE_SHA_INVALID/);
  receipt.candidateSha = SHA; receipt.hostIdSha256 = "";
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, options()), /HOST_ID_INVALID/);
});

test("requires every independent expected binding", () => {
  assert.throws(() => validateSchedulerRuntimeReceipt(fixture(), {}), /EXPECTED_CANDIDATE_SHA_INVALID/);
  const opts = options(); delete opts.expectedHostIdSha256;
  assert.throws(() => validateSchedulerRuntimeReceipt(fixture(), opts), /EXPECTED_HOST_ID_SHA256_INVALID/);
  const opts2 = options(); delete opts2.expectedUnitDigests["hrb-coordinator.timer"].timerUnitSha256;
  assert.throws(() => validateSchedulerRuntimeReceipt(fixture(), opts2), /EXPECTED_TIMER_UNIT_DIGEST_INVALID/);
  const opts3 = options(); delete opts3.expectedCatchUpEvidenceSha256;
  assert.throws(() => validateSchedulerRuntimeReceipt(fixture(), opts3), /EXPECTED_CATCH_UP_EVIDENCE_SHA256_INVALID/);
});

test("rejects an arbitrary catch-up evidence digest", () => {
  const receipt = fixture();
  receipt.catchUp.evidenceDigestSha256 = "f".repeat(64);
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, options()), /CATCH_UP_EVIDENCE_DIGEST_MISMATCH/);
});

test("rejects a coherently rewritten event that differs from the independent evidence digest", () => {
  const receipt = fixture();
  const opts = options(receipt);
  receipt.timers[1].lastTriggerAt = "2026-10-17T20:59:59.000Z";
  receipt.catchUp.evidenceDigestSha256 = schedulerEvidenceSha256(receipt);
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, opts), /EXPECTED_CATCH_UP_EVIDENCE_MISMATCH/);
});

test("rejects a different candidate or host", () => {
  const opts = options(); opts.expectedCandidateSha = "e".repeat(40);
  assert.throws(() => validateSchedulerRuntimeReceipt(fixture(), opts), /CANDIDATE_SHA_MISMATCH/);
  const opts2 = options(); opts2.expectedHostIdSha256 = "e".repeat(64);
  assert.throws(() => validateSchedulerRuntimeReceipt(fixture(), opts2), /HOST_ID_MISMATCH/);
});

test("rejects installed unit content that differs from the reviewed files", () => {
  const receipt = fixture(); receipt.timers[0].timerUnitSha256 = "e".repeat(64);
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, options()), /TIMER_UNIT_DIGEST_MISMATCH/);
});

test("rejects missing or duplicated timers", () => {
  const receipt = fixture(); receipt.timers.pop();
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, options()), /TIMER_SET_INCOMPLETE/);
  const receipt2 = fixture(); receipt2.timers[1] = receipt2.timers[0];
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt2, options()), /TIMER_DUPLICATE/);
});

test("rejects inactive, disabled or failed services", () => {
  const receipt = fixture(); receipt.timers[0].activeState = "inactive";
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, options()), /TIMER_NOT_ACTIVE/);
  const receipt2 = fixture(); receipt2.timers[0].serviceResult = "failed";
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt2, options()), /SERVICE_RESULT_NOT_SUCCESS/);
});

test("rejects missing installed-unit or state digests", () => {
  const receipt = fixture(); receipt.timers[0].timerUnitSha256 = "";
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, options()), /TIMER_UNIT_DIGEST_INVALID/);
});

test("rejects a reboot claim when the boot identity did not change", () => {
  const receipt = fixture(); receipt.postRestartBootIdSha256 = receipt.preRestartBootIdSha256;
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, options()), /HOST_REBOOT_ID_UNCHANGED/);
});

test("rejects zero or duplicate catch-up dispatch", () => {
  const receipt = fixture(); receipt.catchUp.dispatchCount = 0;
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, options()), /CATCH_UP_DISPATCH_COUNT_INVALID/);
  const receipt2 = fixture(); receipt2.catchUp.duplicateDispatchCount = 1;
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt2, options()), /CATCH_UP_DUPLICATE_DETECTED/);
});

test("rejects overlap and lost durable state", () => {
  const receipt = fixture(); receipt.catchUp.overlapDetected = true;
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, options()), /SCHEDULER_OVERLAP_DETECTED/);
  const receipt2 = fixture(); receipt2.catchUp.stateContinuity = false;
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt2, options()), /SCHEDULER_STATE_CONTINUITY_FAILED/);
});

test("rejects a continuity claim without pre/post state digests", () => {
  const receipt = fixture();
  delete receipt.catchUp.preRestartStateFileSha256;
  delete receipt.catchUp.postRestartStateFileSha256;
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, options()), /PRE_RESTART_STATE_DIGEST_INVALID/);
});

test("rejects changed or unbound state across restart", () => {
  const receipt = fixture(); receipt.catchUp.postRestartStateFileSha256 = "e".repeat(64);
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, options()), /STATE_DIGEST_CHANGED_ACROSS_RESTART/);
  const receipt2 = fixture(); receipt2.catchUp.preRestartStateFileSha256 = receipt2.catchUp.postRestartStateFileSha256 = "e".repeat(64);
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt2, options()), /STATE_DIGEST_NOT_BOUND_TO_TIMER/);
});

test("binds catch-up to the expected timer and latest schedule interval", () => {
  const receipt = fixture(); receipt.catchUp.service = "hrb-platform-maintenance.service";
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, options()), /CATCH_UP_TIMER_SERVICE_INVALID/);
  const receipt2 = fixture(); receipt2.catchUp.missedDueAt = "2026-10-17T20:40:00.000Z";
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt2, options()), /MISSED_DUE_OUTSIDE_LATEST_INTERVAL/);
  const receipt3 = fixture(); receipt3.catchUp.startedAt = "2026-10-17T20:58:10.000Z";
  receipt3.timers[0].lastTriggerAt = "2026-10-17T21:00:00.000Z";
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt3, options()), /CATCH_UP_TRIGGER_NOT_BOUND/);
});

test("rejects raw host or credential fields", () => {
  const receipt = fixture(); receipt.hostname = "hrb705";
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, options()), /SENSITIVE_HOST_FIELD_FORBIDDEN/);
});

test("CLI fails closed without independent bindings", () => {
  const result = spawnSync(process.execPath, [SCRIPT, receiptFile(freshCliFixture())], { encoding: "utf8", env: process.env });
  assert.equal(result.status, 1); assert.match(result.stderr, /EXPECTED_CANDIDATE_SHA_INVALID/);
});

test("CLI rejects a valid-looking receipt from a different candidate", () => {
  const receipt = freshCliFixture(); const env = cliEnv(receipt); env.EXPECTED_CANDIDATE_SHA = "e".repeat(40);
  const result = spawnSync(process.execPath, [SCRIPT, receiptFile(receipt)], { encoding: "utf8", env });
  assert.equal(result.status, 1); assert.match(result.stderr, /CANDIDATE_SHA_MISMATCH/);
});

test("CLI accepts only the exact candidate, host and reviewed unit digests", () => {
  const receipt = freshCliFixture();
  const result = spawnSync(process.execPath, [SCRIPT, receiptFile(receipt)], { encoding: "utf8", env: cliEnv(receipt) });
  assert.equal(result.status, 0); assert.match(result.stdout, /\"status\":\"PASS\"/);
});

test("rejects stale last-trigger evidence and a timer whose next activation is too far away", () => {
  const receipt = fixture();
  receipt.timers[1].nextTriggerAt = "2027-10-17T21:05:00.000Z";
  receipt.catchUp.evidenceDigestSha256 = schedulerEvidenceSha256(receipt);
  assert.throws(() => validateSchedulerRuntimeReceipt(receipt, options(receipt)), /NEXT_TRIGGER_TOO_FAR/);
  const stale = fixture();
  stale.timers[1].lastTriggerAt = "2025-10-17T21:00:00.000Z";
  stale.catchUp.evidenceDigestSha256 = schedulerEvidenceSha256(stale);
  assert.throws(() => validateSchedulerRuntimeReceipt(stale, options(stale)), /LAST_TRIGGER_STALE/);
});




