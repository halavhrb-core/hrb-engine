import assert from "node:assert/strict";
import test from "node:test";
import { ReadinessError, evaluateReadiness } from "../../packages/readiness/dist/index.js";

const digest = (value) => "sha256:" + value.repeat(64).slice(0, 64);
const passing = (id) => ({
  id,
  label: { ar: `بوابة ${id}`, en: `${id} gate` },
  state: "pass",
  evidence: digest("a"),
  requiredForLaunch: true
});

test("launch requires policy coverage, bilingual labels, and immutable evidence", () => {
  const report = evaluateReadiness([passing("build"), passing("recovery")], {
    requiredGateIds: ["build", "recovery"],
    requiredLocales: ["ar", "en"]
  });
  assert.equal(report.launchable, true);
  assert.equal(report.score, 100);
  assert.deepEqual(report.missingGates, []);
  assert.deepEqual(report.missingTranslations, []);
});

test("blocked and external gates remain distinct and fail closed", () => {
  const report = evaluateReadiness([
    passing("build"),
    {
      id: "actions",
      label: { ar: "إجراءات GitHub", en: "GitHub Actions" },
      state: "blocked",
      requiredForLaunch: true
    },
    {
      id: "zatca",
      label: { ar: "ثقة إنتاج فاتورة", en: "ZATCA production trust" },
      state: "external_input_required",
      requiredForLaunch: true
    }
  ]);
  assert.equal(report.launchable, false);
  assert.equal(report.score, 33);
  assert.deepEqual(report.blockers, ["actions"]);
  assert.deepEqual(report.externalInputs, ["zatca"]);
});

test("missing policy gate and translation fail closed", () => {
  const report = evaluateReadiness(
    [{ ...passing("build"), label: { ar: "", en: "Build" } }],
    { requiredGateIds: ["build", "recovery"], requiredLocales: ["ar", "en"] }
  );
  assert.equal(report.launchable, false);
  assert.deepEqual(report.missingGates, ["recovery"]);
  assert.deepEqual(report.missingTranslations, ["build:ar"]);
});

test("blank or descriptive evidence is rejected", () => {
  for (const evidence of [undefined, "passed locally", "sha256:build"]) {
    assert.throws(
      () => evaluateReadiness([{ ...passing("build"), evidence }]),
      (error) => error instanceof ReadinessError && error.code === "READINESS_EVIDENCE_INVALID"
    );
  }
});

test("duplicate and empty definitions are rejected", () => {
  assert.throws(
    () => evaluateReadiness([passing("build"), passing("build")]),
    (error) => error instanceof ReadinessError && error.code === "READINESS_GATE_DUPLICATE"
  );
  assert.throws(
    () => evaluateReadiness([]),
    (error) => error instanceof ReadinessError && error.code === "READINESS_GATES_REQUIRED"
  );
});
