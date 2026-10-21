import { spawnSync } from "node:child_process";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const defaultReceipt = path.join(root, "artifacts/onboarding-acceptance-result.json");

export const acceptancePlan = Object.freeze([
  { id: "configuration", command: "pnpm", args: ["test:onboarding-config"] },
  { id: "typecheck", command: "pnpm", args: ["check:onboarding"] },
  { id: "application", command: "pnpm", args: ["test:onboarding"] },
  { id: "build", command: "pnpm", args: ["build:onboarding"] },
  {
    id: "manifest",
    command: process.execPath,
    args: [
      "scripts/verify-onboarding-acceptance-manifest.mjs",
      "dist-onboarding/acceptance-manifest.json",
      "$SOURCE_SHA",
    ],
  },
]);

function writeReceipt(receiptPath, receipt) {
  mkdirSync(path.dirname(receiptPath), { recursive: true });
  const temporary = receiptPath + "." + process.pid + ".tmp";
  writeFileSync(temporary, JSON.stringify(receipt, null, 2) + "\n", {
    encoding: "utf8",
    mode: 0o600,
  });
  renameSync(temporary, receiptPath);
}

function defaultExecute(gate) {
  const result = spawnSync(gate.command, gate.args, {
    cwd: root,
    env: process.env,
    stdio: "inherit",
    shell: false,
  });
  return {
    status: result.status,
    signal: result.signal ?? null,
    error: result.error ? result.error.code ?? "EXECUTION_ERROR" : null,
  };
}

export function runAcceptance({
  sourceSha,
  receiptPath = defaultReceipt,
  execute = defaultExecute,
  now = () => new Date().toISOString(),
} = {}) {
  const startedAt = now();
  const validSha = /^[a-f0-9]{40}$/.test(sourceSha ?? "");
  const gates = acceptancePlan.map(gate => ({
    id: gate.id,
    command: [gate.command, ...gate.args.map(value =>
      value === "$SOURCE_SHA" ? sourceSha ?? "UNVERIFIED" : value
    )],
    status: "NOT_RUN",
    exitCode: null,
    signal: null,
    error: null,
  }));

  let failedGate = validSha ? null : "source";
  if (validSha) {
    for (let index = 0; index < acceptancePlan.length; index += 1) {
      const planned = acceptancePlan[index];
      const gate = {
        ...planned,
        args: planned.args.map(value => value === "$SOURCE_SHA" ? sourceSha : value),
      };
      let result;
      try {
        result = execute(gate) ?? {};
      } catch {
        result = { status: null, signal: null, error: "EXECUTION_ERROR" };
      }
      const passed = result.status === 0 && !result.error && !result.signal;
      gates[index] = {
        ...gates[index],
        status: passed ? "PASS" : "FAIL",
        exitCode: Number.isInteger(result.status) ? result.status : null,
        signal: result.signal ?? null,
        error: result.error ?? (passed ? null : "NON_ZERO_EXIT"),
      };
      if (!passed) {
        failedGate = planned.id;
        break;
      }
    }
  }

  const receipt = {
    schemaVersion: 1,
    scope: "REGISTRATION_AND_INITIAL_SETUP",
    sourceSha: validSha ? sourceSha : "UNVERIFIED",
    startedAt,
    completedAt: now(),
    status: !validSha
      ? "SOURCE_SHA_UNVERIFIED"
      : failedGate
        ? "SOURCE_GATE_FAILED"
        : "SOURCE_GATES_PASSED_RUNTIME_ACCEPTANCE_PENDING",
    failedGate,
    accepted: false,
    deployed: false,
    customerDataUsed: false,
    gates,
  };
  writeReceipt(receiptPath, receipt);
  return { receipt, exitCode: failedGate ? 1 : 0 };
}

const isMain = process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const result = runAcceptance({
    sourceSha: process.env.GITHUB_SHA ?? process.env.HRB_ACCEPTANCE_SOURCE_SHA,
  });
  console.log("ONBOARDING_ACCEPTANCE_RECEIPT=" + defaultReceipt);
  console.log("ONBOARDING_ACCEPTANCE_STATUS=" + result.receipt.status);
  process.exitCode = result.exitCode;
}
