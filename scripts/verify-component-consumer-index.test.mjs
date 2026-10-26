import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { buildVerificationReceipt, verifyComponentConsumerIndex } from "./verify-component-consumer-index.mjs";

const SHA = "a".repeat(40);

function fixture(overrides = {}) {
  const components = overrides.components ?? [{
    name: "axios", dependencyKind: "RUNTIME", declaredSpecifier: "^1", resolvedVersions: ["1.0.0"],
    licenseClaims: ["MIT"], location: "package.json", purpose: "IMPORTED_BY_ACTIVE_SOURCE",
    customerImpact: "Runtime path.", consumerEvidence: ["src/app.ts"], testEvidence: ["src/app.test.ts"],
    consumerStatus: "PROVEN_IN_REPOSITORY", testStatus: "DIRECT_TEST_IMPORT_FOUND",
    licenseStatus: "ASSERTED_FROM_LOCK_EVIDENCE", installedStatus: "NOT_MEASURED_REPOSITORY_ONLY",
    alternativeDisposition: "KEEP_EXISTING_NO_REPLACEMENT_GAP_PROVEN",
  }];
  return {
    schemaVersion: 1, generatedAt: "2026-10-26T09:00:00.000Z", sourceSha: SHA,
    evidenceBoundary: "Repository evidence only.", components,
    coverage: overrides.coverage ?? {
      directComponents: 1, directRuntimeComponents: 1, directDevelopmentComponents: 0,
      withProvenConsumer: 1, withoutProvenConsumer: 0,
      withDirectTestEvidence: 1, withoutDirectTestEvidence: 0,
      withAssertedLicense: 1, withoutAssertedLicense: 0, transitiveSbomOnly: 2,
    },
  };
}

test("accepts a source-bound internally consistent index", () => {
  const result = verifyComponentConsumerIndex(fixture(), SHA);
  assert.equal(result.status, "PASS");
  assert.deepEqual(result.failures, []);
});

test("fails closed on a source SHA mismatch", () => {
  assert.deepEqual(verifyComponentConsumerIndex(fixture(), "b".repeat(40)).failures, ["SOURCE_SHA_MISMATCH"]);
});

test("fails when coverage arithmetic promotes missing evidence", () => {
  const index = fixture();
  index.coverage.withProvenConsumer = 0;
  const result = verifyComponentConsumerIndex(index, SHA);
  assert.equal(result.status, "FAIL");
  assert.ok(result.failures.includes("COVERAGE_MISMATCH_WITHPROVENCONSUMER"));
});

test("fails when a proven component has no named consumer", () => {
  const index = fixture();
  index.components[0].consumerEvidence = [];
  const result = verifyComponentConsumerIndex(index, SHA);
  assert.ok(result.failures.includes("COMPONENT_0_PROVEN_WITHOUT_CONSUMER"));
});

test("allows NOASSERTION only as an explicit warning", () => {
  const index = fixture();
  index.components[0].licenseClaims = ["NOASSERTION"];
  index.components[0].licenseStatus = "INCOMPLETE_NOASSERTION";
  index.coverage.withAssertedLicense = 0;
  index.coverage.withoutAssertedLicense = 1;
  const result = verifyComponentConsumerIndex(index, SHA);
  assert.equal(result.status, "PASS");
  assert.deepEqual(result.warnings, [{ code: "DIRECT_COMPONENTS_WITH_NOASSERTION", count: 1 }]);
});

test("receipt binds the exact artifact bytes and keeps its claim boundary", () => {
  const raw = `${JSON.stringify(fixture(), null, 2)}\n`;
  const first = buildVerificationReceipt(raw, SHA, "2026-10-26T09:01:00.000Z");
  const second = buildVerificationReceipt(raw.replace("Runtime path.", "Runtime path changed."), SHA, "2026-10-26T09:01:00.000Z");
  assert.equal(first.status, "PASS");
  assert.notEqual(first.artifactSha256, second.artifactSha256);
  assert.match(first.evidenceBoundary, /not proof of installation/i);
});

test("CLI writes a source-bound receipt and exits nonzero on mismatch", () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "hrb-component-index-"));
  const artifact = path.join(root, "index.json");
  const receipt = path.join(root, "receipt.json");
  writeFileSync(artifact, `${JSON.stringify(fixture(), null, 2)}\n`);
  const script = fileURLToPath(new URL("./verify-component-consumer-index.mjs", import.meta.url));
  const accepted = spawnSync(process.execPath, [script, artifact, SHA, receipt], {
    encoding: "utf8",
    env: { ...process.env, SOURCE_DATE_EPOCH: "1792990800" },
  });
  assert.equal(accepted.status, 0, accepted.stderr);
  assert.equal(JSON.parse(readFileSync(receipt, "utf8")).status, "PASS");
  const rejected = spawnSync(process.execPath, [script, artifact, "b".repeat(40), receipt], { encoding: "utf8" });
  assert.equal(rejected.status, 1);
  assert.equal(JSON.parse(readFileSync(receipt, "utf8")).status, "FAIL");
});
