import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const gatePlan = Object.freeze([
  { id: "configuration", command: ["pnpm", "test:onboarding-config"] },
  { id: "typecheck", command: ["pnpm", "check:onboarding"] },
  { id: "application", command: ["pnpm", "test:onboarding"] },
  { id: "build", command: ["pnpm", "build:onboarding"] },
  { id: "manifest", command: ["$NODE", "scripts/verify-onboarding-acceptance-manifest.mjs", "$SOURCE_SHA"] },
]);

const rootKeys = [
  "accepted", "completedAt", "customerDataUsed", "deployed", "failedGate",
  "gates", "schemaVersion", "scope", "sourceSha", "startedAt", "status",
].sort();
const gateKeys = ["command", "error", "exitCode", "id", "signal", "status"].sort();

function requireExactKeys(value, expected, message) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(message);
  const actual = Object.keys(value).sort();
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(message);
}

function requireTimestamp(value, message) {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) throw new Error(message);
}

export function validateAcceptanceReceipt(receipt, expectedSourceSha) {
  if (!/^[a-f0-9]{40}$/.test(expectedSourceSha ?? "")) {
    throw new Error("ACCEPTANCE_RECEIPT_EXPECTED_SHA_INVALID");
  }
  requireExactKeys(receipt, rootKeys, "ACCEPTANCE_RECEIPT_ROOT_SHAPE_INVALID");
  if (receipt.schemaVersion !== 1) throw new Error("ACCEPTANCE_RECEIPT_SCHEMA_INVALID");
  if (receipt.scope !== "REGISTRATION_AND_INITIAL_SETUP") throw new Error("ACCEPTANCE_RECEIPT_SCOPE_INVALID");
  if (receipt.sourceSha !== expectedSourceSha) throw new Error("ACCEPTANCE_RECEIPT_SOURCE_SHA_MISMATCH");
  if (receipt.accepted !== false || receipt.deployed !== false || receipt.customerDataUsed !== false) {
    throw new Error("ACCEPTANCE_RECEIPT_UNSUPPORTED_SUCCESS_CLAIM");
  }
  requireTimestamp(receipt.startedAt, "ACCEPTANCE_RECEIPT_STARTED_AT_INVALID");
  requireTimestamp(receipt.completedAt, "ACCEPTANCE_RECEIPT_COMPLETED_AT_INVALID");
  if (Date.parse(receipt.completedAt) < Date.parse(receipt.startedAt)) {
    throw new Error("ACCEPTANCE_RECEIPT_TIME_ORDER_INVALID");
  }
  if (!Array.isArray(receipt.gates) || receipt.gates.length !== gatePlan.length) {
    throw new Error("ACCEPTANCE_RECEIPT_GATE_COUNT_INVALID");
  }

  let failureIndex = -1;
  receipt.gates.forEach((gate, index) => {
    requireExactKeys(gate, gateKeys, "ACCEPTANCE_RECEIPT_GATE_SHAPE_INVALID");
    const planned = gatePlan[index];
    if (gate.id !== planned.id) throw new Error("ACCEPTANCE_RECEIPT_GATE_ORDER_INVALID");
    if (!Array.isArray(gate.command) || gate.command.some(value => typeof value !== "string")) {
      throw new Error("ACCEPTANCE_RECEIPT_GATE_COMMAND_INVALID");
    }
    if (planned.id === "manifest") {
      if (gate.command.length !== 3 || !/(^|[/\\])node(?:\.exe)?$/.test(gate.command[0]) ||
          gate.command[1] !== planned.command[1] || gate.command[2] !== expectedSourceSha) {
        throw new Error("ACCEPTANCE_RECEIPT_GATE_COMMAND_INVALID");
      }
    } else if (JSON.stringify(gate.command) !== JSON.stringify(planned.command)) {
      throw new Error("ACCEPTANCE_RECEIPT_GATE_COMMAND_INVALID");
    }
    if (!["PASS", "FAIL", "NOT_RUN"].includes(gate.status)) {
      throw new Error("ACCEPTANCE_RECEIPT_GATE_STATUS_INVALID");
    }
    if (gate.status === "PASS") {
      if (failureIndex >= 0 || gate.exitCode !== 0 || gate.signal !== null || gate.error !== null) {
        throw new Error("ACCEPTANCE_RECEIPT_PASS_STATE_INVALID");
      }
    } else if (gate.status === "FAIL") {
      if (failureIndex >= 0 || (gate.exitCode === 0 && gate.signal === null && gate.error === null)) {
        throw new Error("ACCEPTANCE_RECEIPT_FAILURE_STATE_INVALID");
      }
      if (gate.exitCode !== null && !Number.isInteger(gate.exitCode)) {
        throw new Error("ACCEPTANCE_RECEIPT_FAILURE_EXIT_INVALID");
      }
      failureIndex = index;
    } else if (gate.exitCode !== null || gate.signal !== null || gate.error !== null) {
      throw new Error("ACCEPTANCE_RECEIPT_NOT_RUN_STATE_INVALID");
    }
    if (failureIndex >= 0 && index > failureIndex && gate.status !== "NOT_RUN") {
      throw new Error("ACCEPTANCE_RECEIPT_FAIL_FAST_INVALID");
    }
  });

  if (failureIndex < 0) {
    if (receipt.gates.some(gate => gate.status !== "PASS") || receipt.failedGate !== null ||
        receipt.status !== "SOURCE_GATES_PASSED_RUNTIME_ACCEPTANCE_PENDING") {
      throw new Error("ACCEPTANCE_RECEIPT_SUCCESS_STATE_INVALID");
    }
  } else if (receipt.failedGate !== gatePlan[failureIndex].id ||
      receipt.status !== "SOURCE_GATE_FAILED") {
    throw new Error("ACCEPTANCE_RECEIPT_FAILURE_SUMMARY_INVALID");
  }
  return receipt;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const receiptPath = process.argv[2];
  const expectedSourceSha = process.argv[3] ?? process.env.GITHUB_SHA;
  if (!receiptPath) throw new Error("ACCEPTANCE_RECEIPT_PATH_REQUIRED");
  const receipt = JSON.parse(readFileSync(receiptPath, "utf8"));
  validateAcceptanceReceipt(receipt, expectedSourceSha);
  console.log("ONBOARDING_ACCEPTANCE_RECEIPT_INTEGRITY=PASS");
  console.log("ONBOARDING_ACCEPTANCE_RECEIPT_STATUS=" + receipt.status);
  console.log("ONBOARDING_ACCEPTANCE_FAILED_GATE=" + (receipt.failedGate ?? "NONE"));
}
