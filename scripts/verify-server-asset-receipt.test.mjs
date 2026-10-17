import assert from "node:assert/strict";
import test from "node:test";
import { validateServerAssetReceipt } from "./verify-server-asset-receipt.mjs";

const NOW = Date.parse("2026-10-17T20:10:00.000Z");
const SHA = "a".repeat(40);

function fixture() {
  const inventory = {
    schemaVersion: 1,
    generatedAt: "2026-10-17T20:09:30.000Z",
    sourceSha: SHA,
    generator: "scripts/collect-asset-inventory.mjs",
    repository: { lockfiles: [{ path: "pnpm-lock.yaml", sha256: "b".repeat(64) }] },
    runtime: {
      source: "AUTHORIZED_HOST_RUNTIME_PROBE",
      hostIdSha256: "c".repeat(64),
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

test("accepts a fresh host-bound full runtime receipt", () => {
  const { inventory, sbom } = fixture();
  assert.deepEqual(validateServerAssetReceipt(inventory, sbom, { nowMs: NOW }), {
    status: "PASS",
    candidateSha: SHA,
    observedAt: "2026-10-17T20:09:00.000Z",
    hostIdSha256: "c".repeat(64),
    logicalCpu: 8,
    memoryBytes: 16_000,
    diskCount: 1,
    containerTotal: 2,
    containerRunning: 1,
    gpuStatus: "NOT_PRESENT",
    sbomPackages: 3,
  });
});

test("rejects repository-only or manually reported server numbers", () => {
  const { inventory, sbom } = fixture();
  inventory.runtime = { status: "UNVERIFIED", cpu: { logicalCount: 8 } };
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, { nowMs: NOW }), /RUNTIME_SOURCE_UNVERIFIED/);
});

test("rejects stale evidence", () => {
  const { inventory, sbom } = fixture();
  inventory.generatedAt = inventory.runtime.observedAt = "2026-10-15T20:09:00.000Z";
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, { nowMs: NOW }), /GENERATED_AT_STALE/);
});

test("rejects missing host identity", () => {
  const { inventory, sbom } = fixture();
  delete inventory.runtime.hostIdSha256;
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, { nowMs: NOW }), /HOST_ID_INVALID/);
});

test("rejects incomplete or inconsistent container probes", () => {
  const { inventory, sbom } = fixture();
  inventory.runtime.containerProbe.total = 1;
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, { nowMs: NOW }), /CONTAINER_TOTAL_MISMATCH/);
});

test("rejects duplicate container identity", () => {
  const { inventory, sbom } = fixture();
  inventory.runtime.containers[1].id = "one";
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, { nowMs: NOW }), /CONTAINER_ID_DUPLICATE/);
});

test("rejects impossible resource counters", () => {
  const { inventory, sbom } = fixture();
  inventory.runtime.memory.freeBytes = 32_000;
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, { nowMs: NOW }), /MEMORY_FREE_EXCEEDS_TOTAL/);
});

test("rejects SBOM not bound to the same candidate", () => {
  const { inventory, sbom } = fixture();
  sbom.name = "hrb-engine-deadbeefdead";
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, { nowMs: NOW }), /SBOM_SOURCE_SHA_MISMATCH/);
});

test("rejects an unproven GPU probe", () => {
  const { inventory, sbom } = fixture();
  inventory.runtime.gpuProbe.status = "UNAVAILABLE";
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, { nowMs: NOW }), /GPU_PROBE_UNVERIFIED/);
});
