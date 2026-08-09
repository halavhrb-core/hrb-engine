import assert from "node:assert/strict";
import test from "node:test";
import {
  ReadinessError,
  evaluateReadiness
} from "../../packages/readiness/dist/index.js";

const passing = (id) => ({
  id,
  label: id,
  state: "pass",
  evidence: "sha256:" + id,
  requiredForLaunch: true
});

test("launch requires every mandatory gate to pass with evidence", () => {
  const report = evaluateReadiness([passing("build"), passing("migration"), passing("recovery")]);
  assert.equal(report.launchable, true);
  assert.equal(report.score, 100);
  assert.deepEqual(report.blockers, []);
});

test("blocked and external gates remain distinct and fail closed", () => {
  const report = evaluateReadiness([
    passing("build"),
    { id: "actions", label: "GitHub Actions", state: "blocked", requiredForLaunch: true },
    { id: "zatca", label: "ZATCA production trust", state: "external_input_required", requiredForLaunch: true }
  ]);
  assert.equal(report.launchable, false);
  assert.equal(report.score, 33);
  assert.deepEqual(report.blockers, ["actions"]);
  assert.deepEqual(report.externalInputs, ["zatca"]);
});

test("passing without immutable evidence is rejected", () => {
  assert.throws(
    () => evaluateReadiness([{ id: "build", label: "Build", state: "pass", requiredForLaunch: true }]),
    (error) => error instanceof ReadinessError && error.code === "READINESS_EVIDENCE_REQUIRED"
  );
});

test("duplicate and empty gate definitions are rejected", () => {
  assert.throws(
    () => evaluateReadiness([passing("build"), passing("build")]),
    (error) => error instanceof ReadinessError && error.code === "READINESS_GATE_DUPLICATE"
  );
  assert.throws(
    () => evaluateReadiness([]),
    (error) => error instanceof ReadinessError && error.code === "READINESS_GATES_REQUIRED"
  );
});
