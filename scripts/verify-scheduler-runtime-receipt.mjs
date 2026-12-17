#!/usr/bin/env node

import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SHA40 = /^[0-9a-f]{40}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const DAILY_INTERVAL_MS = 24 * 60 * 60 * 1000;
const CATCH_UP_LIMIT_MS = 5 * 60 * 1000;

// Both reviewed OnCalendar=09:00 Asia/Riyadh units fire at 06:00 UTC.
function latestDueAtOrBefore(instant) {
  const due = new Date(instant);
  due.setUTCHours(6, 0, 0, 0);
  return due.getTime() > instant ? due.getTime() - DAILY_INTERVAL_MS : due.getTime();
}

const TRIGGER_BINDING_TOLERANCE_MS = 60 * 1000;
const RESTART_EVENT_MAX_AGE_MS = 15 * 60 * 1000;
const EXPECTED_TIMERS = new Map([
  ["hrb-coordinator.timer", "hrb-coordinator.service"],
  ["hrb-platform-maintenance.timer", "hrb-platform-maintenance.service"],
]);

export class SchedulerRuntimeReceiptError extends Error {
  constructor(code) {
    super(code);
    this.name = "SchedulerRuntimeReceiptError";
    this.code = code;
  }
}

function requireCondition(condition, code) {
  if (!condition) throw new SchedulerRuntimeReceiptError(code);
}

function timestamp(value, code) {
  const parsed = Date.parse(value);
  requireCondition(Number.isFinite(parsed), `${code}_INVALID`);
  return parsed;
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map(key =>
      `${JSON.stringify(key)}:${canonicalJson(value[key])}`
    ).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function schedulerEvidenceSha256(receipt) {
  const catchUp = { ...(receipt?.catchUp ?? {}) };
  delete catchUp.evidenceDigestSha256;
  const payload = {
    schemaVersion: receipt?.schemaVersion,
    source: receipt?.source,
    candidateSha: receipt?.candidateSha,
    hostIdSha256: receipt?.hostIdSha256,
    preRestartBootIdSha256: receipt?.preRestartBootIdSha256,
    postRestartBootIdSha256: receipt?.postRestartBootIdSha256,
    restartKind: receipt?.restartKind,
    restartAt: receipt?.restartAt,
    observedAt: receipt?.observedAt,
    timers: receipt?.timers,
    catchUp,
  };
  return createHash("sha256").update(canonicalJson(payload)).digest("hex");
}

function assertNoSensitiveHostFields(receipt) {
  const forbidden = new Set(["hostname", "ip", "ipAddress", "environment", "credentials", "secret"]);
  const walk = value => {
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) {
      requireCondition(!forbidden.has(key), "SENSITIVE_HOST_FIELD_FORBIDDEN");
      walk(child);
    }
  };
  walk(receipt);
}

function validateExpectedBindings(options) {
  requireCondition(SHA40.test(options.expectedCandidateSha ?? ""), "EXPECTED_CANDIDATE_SHA_INVALID");
  requireCondition(SHA256.test(options.expectedHostIdSha256 ?? ""), "EXPECTED_HOST_ID_SHA256_INVALID");
  requireCondition(SHA256.test(options.expectedCatchUpEvidenceSha256 ?? ""), "EXPECTED_CATCH_UP_EVIDENCE_SHA256_INVALID");
  for (const unit of EXPECTED_TIMERS.keys()) {
    const expected = options.expectedUnitDigests?.[unit];
    requireCondition(SHA256.test(expected?.timerUnitSha256 ?? ""), "EXPECTED_TIMER_UNIT_DIGEST_INVALID");
    requireCondition(SHA256.test(expected?.serviceUnitSha256 ?? ""), "EXPECTED_SERVICE_UNIT_DIGEST_INVALID");
  }
}

export function validateSchedulerRuntimeReceipt(receipt, options = {}) {
  const nowMs = options.nowMs ?? Date.now();
  const maxAgeMs = options.maxAgeMs ?? 24 * 60 * 60 * 1000;
  validateExpectedBindings(options);

  requireCondition(receipt?.schemaVersion === 1, "SCHEMA_VERSION_UNSUPPORTED");
  requireCondition(receipt?.source === "HRB705_SCHEDULER_RUNTIME_PROBE", "SOURCE_UNVERIFIED");
  requireCondition(SHA40.test(receipt?.candidateSha ?? ""), "CANDIDATE_SHA_INVALID");
  requireCondition(receipt.candidateSha === options.expectedCandidateSha, "CANDIDATE_SHA_MISMATCH");
  requireCondition(SHA256.test(receipt?.hostIdSha256 ?? ""), "HOST_ID_INVALID");
  requireCondition(receipt.hostIdSha256 === options.expectedHostIdSha256, "HOST_ID_MISMATCH");
  requireCondition(SHA256.test(receipt?.postRestartBootIdSha256 ?? ""), "POST_RESTART_BOOT_ID_INVALID");
  requireCondition(SHA256.test(receipt?.preRestartBootIdSha256 ?? ""), "PRE_RESTART_BOOT_ID_INVALID");
  assertNoSensitiveHostFields(receipt);

  const observedAt = timestamp(receipt.observedAt, "OBSERVED_AT");
  requireCondition(observedAt <= nowMs + 60_000, "OBSERVED_AT_FUTURE");
  requireCondition(nowMs - observedAt <= maxAgeMs, "OBSERVED_AT_STALE");

  requireCondition(["HOST_REBOOT", "SYSTEMD_TIMER_MANAGER_RESTART"].includes(receipt.restartKind), "RESTART_KIND_UNPROVEN");
  requireCondition(receipt.preRestartBootIdSha256 !== receipt.postRestartBootIdSha256 || receipt.restartKind === "SYSTEMD_TIMER_MANAGER_RESTART", "HOST_REBOOT_ID_UNCHANGED");
  const restart = timestamp(receipt.restartAt, "RESTART_AT");
  requireCondition(observedAt - restart <= RESTART_EVENT_MAX_AGE_MS, "RESTART_EVENT_STALE");

  requireCondition(Array.isArray(receipt.timers) && receipt.timers.length === EXPECTED_TIMERS.size, "TIMER_SET_INCOMPLETE");
  const seen = new Set();
  for (const timer of receipt.timers) {
    requireCondition(EXPECTED_TIMERS.get(timer.unit) === timer.service, "TIMER_SERVICE_MAPPING_INVALID");
    requireCondition(!seen.has(timer.unit), "TIMER_DUPLICATE");
    seen.add(timer.unit);
    requireCondition(timer.loaded === true, "TIMER_NOT_LOADED");
    requireCondition(timer.unitFileState === "enabled", "TIMER_NOT_ENABLED");
    requireCondition(timer.activeState === "active", "TIMER_NOT_ACTIVE");
    requireCondition(timer.persistent === true, "TIMER_NOT_PERSISTENT");
    requireCondition(SHA256.test(timer.timerUnitSha256 ?? ""), "TIMER_UNIT_DIGEST_INVALID");
    requireCondition(SHA256.test(timer.serviceUnitSha256 ?? ""), "SERVICE_UNIT_DIGEST_INVALID");
    const expected = options.expectedUnitDigests[timer.unit];
    requireCondition(timer.timerUnitSha256 === expected.timerUnitSha256, "TIMER_UNIT_DIGEST_MISMATCH");
    requireCondition(timer.serviceUnitSha256 === expected.serviceUnitSha256, "SERVICE_UNIT_DIGEST_MISMATCH");
    requireCondition(timer.serviceResult === "success", "SERVICE_RESULT_NOT_SUCCESS");
    requireCondition(timer.serviceExecMainStatus === 0, "SERVICE_EXIT_STATUS_NOT_ZERO");
    const lastTrigger = timestamp(timer.lastTriggerAt, "LAST_TRIGGER_AT");
    const nextTrigger = timestamp(timer.nextTriggerAt, "NEXT_TRIGGER_AT");
    requireCondition(lastTrigger <= observedAt, "LAST_TRIGGER_AFTER_OBSERVATION");
    requireCondition(nextTrigger > observedAt, "NEXT_TRIGGER_NOT_FUTURE");
    requireCondition(
      observedAt - lastTrigger <= DAILY_INTERVAL_MS + TRIGGER_BINDING_TOLERANCE_MS,
      "LAST_TRIGGER_STALE",
    );
    requireCondition(
      nextTrigger - observedAt <= DAILY_INTERVAL_MS + TRIGGER_BINDING_TOLERANCE_MS,
      "NEXT_TRIGGER_TOO_FAR",
    );
    requireCondition(
      nextTrigger === latestDueAtOrBefore(observedAt) + DAILY_INTERVAL_MS,
      "NEXT_TRIGGER_OFF_SCHEDULE",
    );
    requireCondition(SHA256.test(timer.stateFileSha256 ?? ""), "STATE_FILE_DIGEST_INVALID");
  }
  requireCondition(seen.size === EXPECTED_TIMERS.size, "TIMER_SET_INCOMPLETE");

  const missedDue = timestamp(receipt.catchUp?.missedDueAt, "MISSED_DUE_AT");
  const catchUpStarted = timestamp(receipt.catchUp?.startedAt, "CATCH_UP_STARTED_AT");
  const catchUpCompleted = timestamp(receipt.catchUp?.completedAt, "CATCH_UP_COMPLETED_AT");
  requireCondition(EXPECTED_TIMERS.get(receipt.catchUp?.timerUnit) === receipt.catchUp?.service, "CATCH_UP_TIMER_SERVICE_INVALID");
  const catchUpTimer = receipt.timers.find(timer => timer.unit === receipt.catchUp.timerUnit);
  requireCondition(Boolean(catchUpTimer), "CATCH_UP_TIMER_MISSING");
  requireCondition(missedDue < restart, "MISSED_DUE_NOT_BEFORE_RESTART");
  requireCondition(missedDue === latestDueAtOrBefore(restart - 1), "MISSED_DUE_OUTSIDE_LATEST_INTERVAL");
  requireCondition(restart <= catchUpStarted && catchUpStarted <= catchUpCompleted && catchUpCompleted <= observedAt, "CATCH_UP_SEQUENCE_INVALID");
  requireCondition(catchUpStarted - restart <= CATCH_UP_LIMIT_MS, "CATCH_UP_START_DELAY_EXCEEDED");
  requireCondition(catchUpCompleted - catchUpStarted <= CATCH_UP_LIMIT_MS, "CATCH_UP_DURATION_EXCEEDED");
  requireCondition(Math.abs(timestamp(catchUpTimer.lastTriggerAt, "CATCH_UP_TIMER_LAST_TRIGGER_AT") - catchUpStarted) <= TRIGGER_BINDING_TOLERANCE_MS, "CATCH_UP_TRIGGER_NOT_BOUND");
  requireCondition(receipt.catchUp.dispatchCount === 1, "CATCH_UP_DISPATCH_COUNT_INVALID");
  requireCondition(receipt.catchUp.duplicateDispatchCount === 0, "CATCH_UP_DUPLICATE_DETECTED");
  requireCondition(receipt.catchUp.overlapDetected === false, "SCHEDULER_OVERLAP_DETECTED");
  requireCondition(receipt.catchUp.stateContinuity === true, "SCHEDULER_STATE_CONTINUITY_FAILED");
  requireCondition(SHA256.test(receipt.catchUp.preRestartStateFileSha256 ?? ""), "PRE_RESTART_STATE_DIGEST_INVALID");
  requireCondition(SHA256.test(receipt.catchUp.postRestartStateFileSha256 ?? ""), "POST_RESTART_STATE_DIGEST_INVALID");
  requireCondition(receipt.catchUp.preRestartStateFileSha256 === receipt.catchUp.postRestartStateFileSha256, "STATE_DIGEST_CHANGED_ACROSS_RESTART");
  requireCondition(receipt.catchUp.postRestartStateFileSha256 === catchUpTimer.stateFileSha256, "STATE_DIGEST_NOT_BOUND_TO_TIMER");
  requireCondition(SHA256.test(receipt.catchUp.evidenceDigestSha256 ?? ""), "CATCH_UP_EVIDENCE_DIGEST_INVALID");
  const evidenceDigestSha256 = schedulerEvidenceSha256(receipt);
  requireCondition(receipt.catchUp.evidenceDigestSha256 === evidenceDigestSha256, "CATCH_UP_EVIDENCE_DIGEST_MISMATCH");
  requireCondition(evidenceDigestSha256 === options.expectedCatchUpEvidenceSha256, "EXPECTED_CATCH_UP_EVIDENCE_MISMATCH");

  return {
    status: "PASS",
    candidateSha: receipt.candidateSha,
    observedAt: receipt.observedAt,
    restartKind: receipt.restartKind,
    timerCount: receipt.timers.length,
    catchUpDispatchCount: 1,
    duplicateDispatchCount: 0,
    overlapDetected: false,
    stateContinuity: true,
    evidenceDigestSha256,
  };
}

function cliOptions(env) {
  return {
    expectedCandidateSha: env.EXPECTED_CANDIDATE_SHA,
    expectedHostIdSha256: env.EXPECTED_HOST_ID_SHA256,
    expectedCatchUpEvidenceSha256: env.EXPECTED_CATCH_UP_EVIDENCE_SHA256,
    expectedUnitDigests: {
      "hrb-coordinator.timer": {
        timerUnitSha256: env.EXPECTED_COORDINATOR_TIMER_SHA256,
        serviceUnitSha256: env.EXPECTED_COORDINATOR_SERVICE_SHA256,
      },
      "hrb-platform-maintenance.timer": {
        timerUnitSha256: env.EXPECTED_MAINTENANCE_TIMER_SHA256,
        serviceUnitSha256: env.EXPECTED_MAINTENANCE_SERVICE_SHA256,
      },
    },
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const receiptPath = process.argv[2];
  if (!receiptPath) {
    process.stderr.write("Usage: EXPECTED_CANDIDATE_SHA=<sha> EXPECTED_HOST_ID_SHA256=<sha256> EXPECTED_CATCH_UP_EVIDENCE_SHA256=<sha256> EXPECTED_COORDINATOR_TIMER_SHA256=<sha256> EXPECTED_COORDINATOR_SERVICE_SHA256=<sha256> EXPECTED_MAINTENANCE_TIMER_SHA256=<sha256> EXPECTED_MAINTENANCE_SERVICE_SHA256=<sha256> verify-scheduler-runtime-receipt.mjs <receipt.json>\n");
    process.exitCode = 2;
  } else {
    try {
      const receipt = JSON.parse(readFileSync(receiptPath, "utf8"));
      process.stdout.write(`${JSON.stringify(validateSchedulerRuntimeReceipt(receipt, cliOptions(process.env)))}\n`);
    } catch (error) {
      process.stderr.write(`${error.code ?? "RECEIPT_INVALID"}: ${error.message}\n`);
      process.exitCode = 1;
    }
  }
}




