import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { validateServerAssetReceipt } from "./verify-server-asset-receipt.mjs";

const NOW = Date.parse("2026-10-17T20:10:00.000Z");
const SHA = "a".repeat(40);
const HOST_ID = "c".repeat(64);
const OPTIONS = { nowMs: NOW, expectedCandidateSha: SHA, expectedHostIdSha256: HOST_ID };

function fixture() {
  const inventory = {
    schemaVersion: 1,
    generatedAt: "2026-10-17T20:09:30.000Z",
    sourceSha: SHA,
    generator: "scripts/collect-asset-inventory.mjs",
    repository: { lockfiles: [{ path: "pnpm-lock.yaml", sha256: "b".repeat(64) }] },
    runtime: {
      source: "AUTHORIZED_HOST_RUNTIME_PROBE",
      hostIdSha256: HOST_ID,
      observedAt: "2026-10-17T20:09:00.000Z",
      cpu: { logicalCount: 8, models: ["fixture"], loadAverage: [0, 0, 0] },
      memory: { totalBytes: 16_000, freeBytes: 8_000 },
      networkInterfaces: [{ name: "eth0", addressCount: 2, internalCount: 0, externalCount: 2 }],
      disks: [{ filesystem: "/dev/x", totalKiB: 1000, usedKiB: 400, availableKiB: 500, capacity: "40%", mount: "/" }],
      containers: [
        { id: "one", name: "api", state: "running", image: "hrb/api@sha256:fixture", status: "Up" },
        { id: "two", name: "worker", state: "exited", image: "hrb/worker@sha256:fixture", status: "Exited" },
      ],
      containerProbe: { status: "PASS", scope: "ALL", total: 2, running: 1 },
      gpu: [],
      gpuProbe: { status: "NOT_PRESENT" },
    },
    resourceBudget: { status: "OBSERVED_REQUIRES_OPERATOR_REVIEW" },
    conclusions: { pnpmComponentCount: 2 },
  };
  const sbom = { spdxVersion: "SPDX-2.3", name: `hrb-engine-${SHA.slice(0, 12)}`, packages: [{}, {}, {}] };
  return { inventory, sbom };
}

test("accepts a fresh exact-commit expected-host full runtime receipt", () => {
  const { inventory, sbom } = fixture();
  assert.deepEqual(validateServerAssetReceipt(inventory, sbom, OPTIONS), {
    status: "PASS",
    candidateSha: SHA,
    observedAt: "2026-10-17T20:09:00.000Z",
    hostIdSha256: HOST_ID,
    logicalCpu: 8,
    memoryBytes: 16_000,
    diskCount: 1,
    containerTotal: 2,
    containerRunning: 1,
    gpuStatus: "NOT_PRESENT",
    sbomPackages: 3,
  });
});

test("CLI fails closed unless both independent bindings match", () => {
  const root = mkdtempSync(join(tmpdir(), "hrb-asset-receipt-"));
  const inventoryPath = join(root, "inventory.json");
  const sbomPath = join(root, "sbom.json");
  const { inventory, sbom } = fixture();
  const observedAt = new Date().toISOString();
  inventory.generatedAt = observedAt;
  inventory.runtime.observedAt = observedAt;
  writeFileSync(inventoryPath, JSON.stringify(inventory));
  writeFileSync(sbomPath, JSON.stringify(sbom));
  const script = fileURLToPath(new URL("./verify-server-asset-receipt.mjs", import.meta.url));
  const run = (candidate, host) => {
    const env = { ...process.env };
    delete env.EXPECTED_CANDIDATE_SHA;
    delete env.EXPECTED_HOST_ID_SHA256;
    if (candidate !== undefined) env.EXPECTED_CANDIDATE_SHA = candidate;
    if (host !== undefined) env.EXPECTED_HOST_ID_SHA256 = host;
    return spawnSync(process.execPath, [script, inventoryPath, sbomPath], { encoding: "utf8", env });
  };
  assert.equal(run(undefined, undefined).status, 1);
  assert.equal(run("d".repeat(40), HOST_ID).status, 1);
  assert.equal(run(SHA, "e".repeat(64)).status, 1);
  assert.equal(run(SHA, HOST_ID).status, 0);
});

test("rejects a missing independent candidate binding", () => {
  const { inventory, sbom } = fixture();
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, { ...OPTIONS, expectedCandidateSha: undefined }), /EXPECTED_CANDIDATE_SHA_INVALID/);
});

test("rejects a different candidate commit", () => {
  const { inventory, sbom } = fixture();
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, { ...OPTIONS, expectedCandidateSha: "d".repeat(40) }), /CANDIDATE_SHA_MISMATCH/);
});

test("rejects a missing independent host binding", () => {
  const { inventory, sbom } = fixture();
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, { ...OPTIONS, expectedHostIdSha256: undefined }), /EXPECTED_HOST_ID_INVALID/);
});

test("rejects a receipt from a different host", () => {
  const { inventory, sbom } = fixture();
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, { ...OPTIONS, expectedHostIdSha256: "e".repeat(64) }), /HOST_ID_MISMATCH/);
});

test("rejects repository-only or manually reported server numbers", () => {
  const { inventory, sbom } = fixture();
  inventory.runtime = { status: "UNVERIFIED", cpu: { logicalCount: 8 } };
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, OPTIONS), /RUNTIME_SOURCE_UNVERIFIED/);
});

test("rejects stale evidence", () => {
  const { inventory, sbom } = fixture();
  inventory.generatedAt = inventory.runtime.observedAt = "2026-10-15T20:09:00.000Z";
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, OPTIONS), /GENERATED_AT_STALE/);
});

test("rejects missing host identity", () => {
  const { inventory, sbom } = fixture();
  delete inventory.runtime.hostIdSha256;
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, OPTIONS), /HOST_ID_INVALID/);
});

test("rejects incomplete or inconsistent container probes", () => {
  const { inventory, sbom } = fixture();
  inventory.runtime.containerProbe.total = 1;
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, OPTIONS), /CONTAINER_TOTAL_MISMATCH/);
});

test("rejects duplicate container identity", () => {
  const { inventory, sbom } = fixture();
  inventory.runtime.containers[1].id = "one";
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, OPTIONS), /CONTAINER_ID_DUPLICATE/);
});

test("rejects impossible resource counters", () => {
  const { inventory, sbom } = fixture();
  inventory.runtime.memory.freeBytes = 32_000;
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, OPTIONS), /MEMORY_FREE_EXCEEDS_TOTAL/);
});

test("rejects SBOM not bound to the same candidate", () => {
  const { inventory, sbom } = fixture();
  sbom.name = "hrb-engine-deadbeefdead";
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, OPTIONS), /SBOM_SOURCE_SHA_MISMATCH/);
});

test("rejects an unproven GPU probe", () => {
  const { inventory, sbom } = fixture();
  inventory.runtime.gpuProbe.status = "UNAVAILABLE";
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, OPTIONS), /GPU_PROBE_UNVERIFIED/);
});
