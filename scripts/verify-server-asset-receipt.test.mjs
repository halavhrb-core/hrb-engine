import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runtimeSnapshotSha256, validateServerAssetReceipt } from "./verify-server-asset-receipt.mjs";

const NOW = Date.parse("2026-10-17T20:10:00.000Z");
const SHA = "a".repeat(40);
const HOST_ID = "c".repeat(64);
const LOCK_ID = "b".repeat(64);
const PROBE_CHALLENGE = "f".repeat(64);
function fixture() {
  const inventory = {
    schemaVersion: 1,
    generatedAt: "2026-10-17T20:09:30.000Z",
    sourceSha: SHA,
    generator: "scripts/collect-asset-inventory.mjs",
    repository: {
      lockfiles: [{ path: "pnpm-lock.yaml", scope: "ACTIVE", sha256: "b".repeat(64) }],
      canonicalNodeLock: {
        packages: [
          { name: "real-a", version: "1.0.0" },
          { name: "@scope/real-b", version: "2.0.0" },
        ],
      },
    },
    runtime: {
      source: "AUTHORIZED_HOST_RUNTIME_PROBE",
      probeChallenge: PROBE_CHALLENGE,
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
  const sbom = {
    spdxVersion: "SPDX-2.3",
    dataLicense: "CC0-1.0",
    SPDXID: "SPDXRef-DOCUMENT",
    name: `hrb-engine-${SHA.slice(0, 12)}`,
    documentNamespace: `https://hrb.it.com/spdx/hrb-engine/${SHA}`,
    creationInfo: {
      created: inventory.generatedAt,
      creators: ["Tool: scripts/collect-asset-inventory.mjs"],
    },
    documentDescribes: ["SPDXRef-RootPackage"],
    packages: [
      { SPDXID: "SPDXRef-RootPackage", name: "hrb-engine" },
      {
        SPDXID: "SPDXRef-Package-00001",
        name: "real-a",
        versionInfo: "1.0.0",
        externalRefs: [{ referenceCategory: "PACKAGE-MANAGER", referenceType: "purl", referenceLocator: "pkg:npm/real-a@1.0.0" }],
      },
      {
        SPDXID: "SPDXRef-Package-00002",
        name: "@scope/real-b",
        versionInfo: "2.0.0",
        externalRefs: [{ referenceCategory: "PACKAGE-MANAGER", referenceType: "purl", referenceLocator: "pkg:npm/%40scope%2Freal-b@2.0.0" }],
      },
    ],
  };
  return { inventory, sbom };
}

const RUNTIME_ID = runtimeSnapshotSha256(fixture().inventory.runtime);
const OPTIONS = {
  nowMs: NOW,
  expectedCandidateSha: SHA,
  expectedHostIdSha256: HOST_ID,
  expectedLockfileSha256: LOCK_ID,
  expectedRuntimeSha256: RUNTIME_ID,
  expectedProbeChallenge: PROBE_CHALLENGE,
};

test("accepts a fresh exact-commit expected-host full runtime receipt", () => {
  const { inventory, sbom } = fixture();
  assert.deepEqual(validateServerAssetReceipt(inventory, sbom, OPTIONS), {
    status: "PASS",
    candidateSha: SHA,
    observedAt: "2026-10-17T20:09:00.000Z",
    hostIdSha256: HOST_ID,
    lockfileSha256: LOCK_ID,
    runtimeSha256: RUNTIME_ID,
    probeChallenge: PROBE_CHALLENGE,
    logicalCpu: 8,
    memoryBytes: 16_000,
    diskCount: 1,
    containerTotal: 2,
    containerRunning: 1,
    gpuStatus: "NOT_PRESENT",
    sbomPackages: 3,
  });
});

test("CLI fails closed unless every independent binding matches", () => {
  const root = mkdtempSync(join(tmpdir(), "hrb-asset-receipt-"));
  const inventoryPath = join(root, "inventory.json");
  const sbomPath = join(root, "sbom.json");
  const { inventory, sbom } = fixture();
  const observedAt = new Date().toISOString();
  inventory.generatedAt = observedAt;
  inventory.runtime.observedAt = observedAt;
  sbom.creationInfo.created = observedAt;
  writeFileSync(inventoryPath, JSON.stringify(inventory));
  writeFileSync(sbomPath, JSON.stringify(sbom));
  const runtimeId = runtimeSnapshotSha256(inventory.runtime);
  const script = fileURLToPath(new URL("./verify-server-asset-receipt.mjs", import.meta.url));
  const run = (candidate, host, lock, runtime, challenge) => {
    const env = { ...process.env };
    delete env.EXPECTED_CANDIDATE_SHA;
    delete env.EXPECTED_HOST_ID_SHA256;
    delete env.EXPECTED_LOCKFILE_SHA256;
    delete env.EXPECTED_RUNTIME_SHA256;
    delete env.EXPECTED_PROBE_CHALLENGE;
    if (candidate !== undefined) env.EXPECTED_CANDIDATE_SHA = candidate;
    if (host !== undefined) env.EXPECTED_HOST_ID_SHA256 = host;
    if (lock !== undefined) env.EXPECTED_LOCKFILE_SHA256 = lock;
    if (runtime !== undefined) env.EXPECTED_RUNTIME_SHA256 = runtime;
    if (challenge !== undefined) env.EXPECTED_PROBE_CHALLENGE = challenge;
    return spawnSync(process.execPath, [script, inventoryPath, sbomPath], { encoding: "utf8", env });
  };
  assert.equal(run(undefined, undefined, undefined, undefined, undefined).status, 1);
  assert.equal(run("d".repeat(40), HOST_ID, LOCK_ID, runtimeId, PROBE_CHALLENGE).status, 1);
  assert.equal(run(SHA, "e".repeat(64), LOCK_ID, runtimeId, PROBE_CHALLENGE).status, 1);
  assert.equal(run(SHA, HOST_ID, "e".repeat(64), runtimeId, PROBE_CHALLENGE).status, 1);
  assert.equal(run(SHA, HOST_ID, LOCK_ID, "e".repeat(64), PROBE_CHALLENGE).status, 1);
  assert.equal(run(SHA, HOST_ID, LOCK_ID, runtimeId, "e".repeat(64)).status, 1);
  assert.equal(run(SHA, HOST_ID, LOCK_ID, runtimeId, PROBE_CHALLENGE).status, 0);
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

test("rejects a missing independent probe challenge", () => {
  const { inventory, sbom } = fixture();
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, {
    ...OPTIONS,
    expectedProbeChallenge: undefined,
  }), /EXPECTED_PROBE_CHALLENGE_INVALID/);
});

test("rejects a challenge-free or replayed runtime snapshot", () => {
  const missing = fixture();
  delete missing.inventory.runtime.probeChallenge;
  assert.throws(() => validateServerAssetReceipt(missing.inventory, missing.sbom, OPTIONS), /PROBE_CHALLENGE_INVALID/);

  const replayed = fixture();
  replayed.inventory.runtime.probeChallenge = "e".repeat(64);
  const replayedOptions = {
    ...OPTIONS,
    expectedRuntimeSha256: runtimeSnapshotSha256(replayed.inventory.runtime),
  };
  assert.throws(() => validateServerAssetReceipt(replayed.inventory, replayed.sbom, replayedOptions), /PROBE_CHALLENGE_MISMATCH/);
});

test("rejects a missing independent runtime snapshot binding", () => {
  const { inventory, sbom } = fixture();
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, {
    ...OPTIONS,
    expectedRuntimeSha256: undefined,
  }), /EXPECTED_RUNTIME_SHA256_INVALID/);
});

test("rejects a coherently forged runtime container inventory", () => {
  const { inventory, sbom } = fixture();
  inventory.runtime.containers = [
    { id: "evil", name: "miner", state: "running", image: "evil/miner:latest", status: "Up" },
  ];
  inventory.runtime.containerProbe = { status: "PASS", scope: "ALL", total: 1, running: 1 };
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, OPTIONS), /RUNTIME_SNAPSHOT_SHA256_MISMATCH/);
});

test("rejects a missing independent lockfile binding", () => {
  const { inventory, sbom } = fixture();
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, {
    ...OPTIONS,
    expectedLockfileSha256: undefined,
  }), /EXPECTED_LOCKFILE_SHA256_INVALID/);
});

test("rejects a receipt with a different canonical lock digest", () => {
  const { inventory, sbom } = fixture();
  inventory.repository.lockfiles[0].sha256 = "f".repeat(64);
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, OPTIONS), /CANONICAL_LOCK_DIGEST_MISMATCH/);
});

test("rejects multiple active canonical lock identities", () => {
  const { inventory, sbom } = fixture();
  inventory.repository.lockfiles.push({
    path: "pnpm-lock.yaml",
    scope: "ACTIVE",
    sha256: LOCK_ID,
  });
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, OPTIONS), /CANONICAL_LOCK_COUNT_INVALID/);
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

test("rejects a forged SBOM package set with the expected count", () => {
  const { inventory, sbom } = fixture();
  sbom.packages[1] = {
    SPDXID: "SPDXRef-Package-00001",
    name: "forged-a",
    versionInfo: "9.9.9",
    externalRefs: [{ referenceCategory: "PACKAGE-MANAGER", referenceType: "purl", referenceLocator: "pkg:npm/forged-a@9.9.9" }],
  };
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, OPTIONS), /SBOM_PACKAGE_PURL_MISMATCH/);
});

test("rejects an SBOM created for a different inventory observation", () => {
  const { inventory, sbom } = fixture();
  sbom.creationInfo.created = "2026-10-17T20:08:00.000Z";
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, OPTIONS), /SBOM_GENERATED_AT_MISMATCH/);
});

test("rejects duplicate SPDX package identities", () => {
  const { inventory, sbom } = fixture();
  sbom.packages[2].SPDXID = "SPDXRef-Package-00001";
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, OPTIONS), /SBOM_PACKAGE_SPDX_ID_DUPLICATE/);
});

test("rejects an unproven GPU probe", () => {
  const { inventory, sbom } = fixture();
  inventory.runtime.gpuProbe.status = "UNAVAILABLE";
  assert.throws(() => validateServerAssetReceipt(inventory, sbom, OPTIONS), /GPU_PROBE_UNVERIFIED/);
});

