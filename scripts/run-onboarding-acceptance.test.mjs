import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { acceptancePlan, runAcceptance } from "./run-onboarding-acceptance.mjs";

const SOURCE_SHA = "0123456789abcdef0123456789abcdef01234567";

function fixture(callback) {
  const directory = mkdtempSync(path.join(tmpdir(), "hrb-acceptance-runner-"));
  const receiptPath = path.join(directory, "nested", "acceptance.json");
  try {
    return callback({ directory, receiptPath });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test("declares the exact fail-fast gate order", () => {
  assert.deepEqual(
    acceptancePlan.map(gate => gate.id),
    ["configuration", "typecheck", "application", "build", "manifest"],
  );
});

test("writes a non-accepting receipt when every source gate passes", () => {
  fixture(({ receiptPath }) => {
    const executed = [];
    const result = runAcceptance({
      sourceSha: SOURCE_SHA,
      receiptPath,
      execute: gate => {
        executed.push(gate.id);
        return { status: 0 };
      },
      now: (() => {
        const values = ["2026-10-22T00:00:00.000Z", "2026-10-22T00:01:00.000Z"];
        return () => values.shift();
      })(),
    });
    assert.equal(result.exitCode, 0);
    assert.deepEqual(executed, acceptancePlan.map(gate => gate.id));
    assert.equal(result.receipt.status, "SOURCE_GATES_PASSED_RUNTIME_ACCEPTANCE_PENDING");
    assert.equal(result.receipt.accepted, false);
    assert.equal(result.receipt.deployed, false);
    assert.deepEqual(
      result.receipt.gates.map(gate => gate.status),
      ["PASS", "PASS", "PASS", "PASS", "PASS"],
    );
    assert.deepEqual(JSON.parse(readFileSync(receiptPath, "utf8")), result.receipt);
  });
});

test("stops at the first failed gate and records later gates as not run", () => {
  fixture(({ receiptPath }) => {
    const executed = [];
    const result = runAcceptance({
      sourceSha: SOURCE_SHA,
      receiptPath,
      execute: gate => {
        executed.push(gate.id);
        return { status: gate.id === "application" ? 2 : 0 };
      },
    });
    assert.equal(result.exitCode, 1);
    assert.deepEqual(executed, ["configuration", "typecheck", "application"]);
    assert.equal(result.receipt.failedGate, "application");
    assert.deepEqual(
      result.receipt.gates.map(gate => gate.status),
      ["PASS", "PASS", "FAIL", "NOT_RUN", "NOT_RUN"],
    );
  });
});

test("rejects an unverified source SHA before running commands", () => {
  fixture(({ receiptPath }) => {
    let executions = 0;
    const result = runAcceptance({
      sourceSha: "UNCOMMITTED",
      receiptPath,
      execute: () => {
        executions += 1;
        return { status: 0 };
      },
    });
    assert.equal(result.exitCode, 1);
    assert.equal(executions, 0);
    assert.equal(result.receipt.status, "SOURCE_SHA_UNVERIFIED");
    assert.equal(result.receipt.sourceSha, "UNVERIFIED");
    assert.ok(existsSync(receiptPath));
  });
});

test("records execution errors without persisting command output", () => {
  fixture(({ receiptPath }) => {
    const result = runAcceptance({
      sourceSha: SOURCE_SHA,
      receiptPath,
      execute: () => ({
        status: null,
        error: "ENOENT",
        stdout: "must-not-be-stored",
        stderr: "secret-like-output-must-not-be-stored",
      }),
    });
    const serialized = readFileSync(receiptPath, "utf8");
    assert.equal(result.receipt.gates[0].error, "ENOENT");
    assert.doesNotMatch(serialized, /must-not-be-stored|secret-like-output/);
  });
});

test("writes atomically without leaving a temporary receipt", () => {
  fixture(({ directory, receiptPath }) => {
    runAcceptance({
      sourceSha: SOURCE_SHA,
      receiptPath,
      execute: () => ({ status: 0 }),
    });
    assert.deepEqual(readdirSync(path.dirname(receiptPath)), ["acceptance.json"]);
    assert.equal(readdirSync(directory).includes("nested"), true);
  });
});
