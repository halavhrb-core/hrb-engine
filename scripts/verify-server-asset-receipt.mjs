#!/usr/bin/env node

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SHA40 = /^[0-9a-f]{40}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const PROBE_CHALLENGE = /^[0-9a-f]{64}$/;

export class ServerAssetReceiptError extends Error {
  constructor(code) {
    super(code);
    this.name = "ServerAssetReceiptError";
    this.code = code;
  }
}

function requireCondition(condition, code) {
  if (!condition) throw new ServerAssetReceiptError(code);
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function runtimeSnapshotSha256(runtime) {
  return createHash("sha256").update(canonicalJson(runtime)).digest("hex");
}

function requireRecent(value, nowMs, maxAgeMs, code) {
  const timestamp = Date.parse(value);
  requireCondition(Number.isFinite(timestamp), `${code}_INVALID`);
  requireCondition(timestamp <= nowMs + 60_000, `${code}_FUTURE`);
  requireCondition(nowMs - timestamp <= maxAgeMs, `${code}_STALE`);
  return timestamp;
}

function positiveInteger(value) {
  return Number.isInteger(value) && value > 0;
}

function finiteNonNegative(value) {
  return Number.isFinite(value) && value >= 0;
}

function canonicalPurl(name, version) {
  return `pkg:npm/${encodeURIComponent(name)}@${version}`;
}

export function validateServerAssetReceipt(inventory, sbom, options = {}) {
  const nowMs = options.nowMs ?? Date.now();
  const maxAgeMs = options.maxAgeMs ?? 24 * 60 * 60 * 1000;
  const expectedCandidateSha = typeof options.expectedCandidateSha === "string"
    ? options.expectedCandidateSha.toLowerCase()
    : null;
  const expectedHostIdSha256 = typeof options.expectedHostIdSha256 === "string"
    ? options.expectedHostIdSha256.toLowerCase()
    : null;
  const expectedLockfileSha256 = typeof options.expectedLockfileSha256 === "string"
    ? options.expectedLockfileSha256.toLowerCase()
    : null;
  const expectedRuntimeSha256 = typeof options.expectedRuntimeSha256 === "string"
    ? options.expectedRuntimeSha256.toLowerCase()
    : null;
  const expectedProbeChallenge = typeof options.expectedProbeChallenge === "string"
    ? options.expectedProbeChallenge.toLowerCase()
    : null;

  requireCondition(SHA40.test(expectedCandidateSha ?? ""), "EXPECTED_CANDIDATE_SHA_INVALID");
  requireCondition(SHA256.test(expectedHostIdSha256 ?? ""), "EXPECTED_HOST_ID_INVALID");
  requireCondition(SHA256.test(expectedLockfileSha256 ?? ""), "EXPECTED_LOCKFILE_SHA256_INVALID");
  requireCondition(SHA256.test(expectedRuntimeSha256 ?? ""), "EXPECTED_RUNTIME_SHA256_INVALID");
  requireCondition(PROBE_CHALLENGE.test(expectedProbeChallenge ?? ""), "EXPECTED_PROBE_CHALLENGE_INVALID");
  requireCondition(inventory?.schemaVersion === 1, "SCHEMA_VERSION_UNSUPPORTED");
  requireCondition(inventory?.generator === "scripts/collect-asset-inventory.mjs", "GENERATOR_UNTRUSTED");
  requireCondition(SHA40.test(inventory?.sourceSha ?? ""), "CANDIDATE_SHA_INVALID");
  requireCondition(inventory.sourceSha.toLowerCase() === expectedCandidateSha, "CANDIDATE_SHA_MISMATCH");
  const generatedAt = requireRecent(inventory.generatedAt, nowMs, maxAgeMs, "GENERATED_AT");

  const runtime = inventory?.runtime;
  requireCondition(runtime?.source === "AUTHORIZED_HOST_RUNTIME_PROBE", "RUNTIME_SOURCE_UNVERIFIED");
  requireCondition(PROBE_CHALLENGE.test(runtime?.probeChallenge ?? ""), "PROBE_CHALLENGE_INVALID");
  requireCondition(runtime.probeChallenge === expectedProbeChallenge, "PROBE_CHALLENGE_MISMATCH");
  requireCondition(SHA256.test(runtime?.hostIdSha256 ?? ""), "HOST_ID_INVALID");
  requireCondition(runtime.hostIdSha256.toLowerCase() === expectedHostIdSha256, "HOST_ID_MISMATCH");
  const observedAt = requireRecent(runtime.observedAt, nowMs, maxAgeMs, "OBSERVED_AT");
  requireCondition(Math.abs(generatedAt - observedAt) <= 5 * 60 * 1000, "GENERATION_OBSERVATION_DRIFT");

  requireCondition(positiveInteger(runtime?.cpu?.logicalCount), "CPU_INVALID");
  requireCondition(Array.isArray(runtime.cpu.models) && runtime.cpu.models.length > 0, "CPU_MODEL_MISSING");
  requireCondition(Number.isFinite(runtime?.memory?.totalBytes) && runtime.memory.totalBytes > 0, "MEMORY_TOTAL_INVALID");
  requireCondition(finiteNonNegative(runtime?.memory?.freeBytes), "MEMORY_FREE_INVALID");
  requireCondition(runtime.memory.freeBytes <= runtime.memory.totalBytes, "MEMORY_FREE_EXCEEDS_TOTAL");

  requireCondition(Array.isArray(runtime?.disks) && runtime.disks.length > 0, "DISK_INVENTORY_EMPTY");
  for (const disk of runtime.disks) {
    requireCondition(typeof disk.mount === "string" && disk.mount.length > 0, "DISK_MOUNT_INVALID");
    requireCondition(Number.isFinite(disk.totalKiB) && disk.totalKiB > 0, "DISK_TOTAL_INVALID");
    requireCondition(finiteNonNegative(disk.usedKiB) && finiteNonNegative(disk.availableKiB), "DISK_USAGE_INVALID");
    requireCondition(disk.usedKiB <= disk.totalKiB && disk.availableKiB <= disk.totalKiB, "DISK_USAGE_EXCEEDS_TOTAL");
  }

  requireCondition(Array.isArray(runtime?.networkInterfaces) && runtime.networkInterfaces.length > 0, "NETWORK_INVENTORY_EMPTY");
  for (const item of runtime.networkInterfaces) {
    requireCondition(typeof item.name === "string" && item.name.length > 0, "NETWORK_NAME_INVALID");
    requireCondition(finiteNonNegative(item.addressCount), "NETWORK_COUNT_INVALID");
    requireCondition(item.internalCount + item.externalCount === item.addressCount, "NETWORK_COUNT_MISMATCH");
  }

  requireCondition(runtime?.containerProbe?.status === "PASS", "CONTAINER_PROBE_NOT_PASS");
  requireCondition(runtime.containerProbe.scope === "ALL", "CONTAINER_SCOPE_INCOMPLETE");
  requireCondition(Array.isArray(runtime.containers), "CONTAINERS_INVALID");
  const ids = new Set();
  const names = new Set();
  for (const container of runtime.containers) {
    requireCondition(typeof container.id === "string" && container.id.length > 0, "CONTAINER_ID_INVALID");
    requireCondition(typeof container.name === "string" && container.name.length > 0, "CONTAINER_NAME_INVALID");
    requireCondition(typeof container.state === "string" && container.state.length > 0, "CONTAINER_STATE_INVALID");
    requireCondition(!ids.has(container.id), "CONTAINER_ID_DUPLICATE");
    requireCondition(!names.has(container.name), "CONTAINER_NAME_DUPLICATE");
    ids.add(container.id);
    names.add(container.name);
  }
  const running = runtime.containers.filter(item => item.state.toLowerCase() === "running").length;
  requireCondition(runtime.containerProbe.total === runtime.containers.length, "CONTAINER_TOTAL_MISMATCH");
  requireCondition(runtime.containerProbe.running === running, "CONTAINER_RUNNING_MISMATCH");

  requireCondition(["PASS", "NOT_PRESENT"].includes(runtime?.gpuProbe?.status), "GPU_PROBE_UNVERIFIED");
  requireCondition(Array.isArray(runtime.gpu), "GPU_INVENTORY_INVALID");
  if (runtime.gpuProbe.status === "PASS") requireCondition(runtime.gpu.length > 0, "GPU_PASS_WITHOUT_DEVICE");
  if (runtime.gpuProbe.status === "NOT_PRESENT") requireCondition(runtime.gpu.length === 0, "GPU_NOT_PRESENT_WITH_DEVICE");

  const runtimeSha256 = runtimeSnapshotSha256(runtime);
  requireCondition(runtimeSha256 === expectedRuntimeSha256, "RUNTIME_SNAPSHOT_SHA256_MISMATCH");

  const lockfiles = inventory?.repository?.lockfiles;
  requireCondition(Array.isArray(lockfiles), "CANONICAL_LOCK_DIGEST_MISSING");
  const activePnpmLocks = lockfiles.filter(item =>
    item?.path === "pnpm-lock.yaml" && item?.scope === "ACTIVE");
  requireCondition(activePnpmLocks.length === 1, "CANONICAL_LOCK_COUNT_INVALID");
  const lockfileSha256 = activePnpmLocks[0]?.sha256?.toLowerCase();
  requireCondition(SHA256.test(lockfileSha256 ?? ""), "CANONICAL_LOCK_DIGEST_MISSING");
  requireCondition(lockfileSha256 === expectedLockfileSha256, "CANONICAL_LOCK_DIGEST_MISMATCH");
  requireCondition(inventory?.resourceBudget?.status === "OBSERVED_REQUIRES_OPERATOR_REVIEW", "RESOURCE_BUDGET_NOT_OBSERVED");

  requireCondition(sbom?.spdxVersion === "SPDX-2.3", "SBOM_VERSION_INVALID");
  requireCondition(sbom?.dataLicense === "CC0-1.0" && sbom?.SPDXID === "SPDXRef-DOCUMENT", "SBOM_DOCUMENT_INVALID");
  requireCondition(sbom?.name === `hrb-engine-${inventory.sourceSha.slice(0, 12)}`, "SBOM_SOURCE_SHA_MISMATCH");
  requireCondition(sbom?.documentNamespace === `https://hrb.it.com/spdx/hrb-engine/${inventory.sourceSha}`, "SBOM_NAMESPACE_MISMATCH");
  requireCondition(sbom?.creationInfo?.created === inventory.generatedAt, "SBOM_GENERATED_AT_MISMATCH");
  requireCondition(Array.isArray(sbom?.creationInfo?.creators) && sbom.creationInfo.creators.includes("Tool: scripts/collect-asset-inventory.mjs"), "SBOM_CREATOR_UNTRUSTED");
  requireCondition(Array.isArray(sbom?.documentDescribes) && sbom.documentDescribes.length === 1 && sbom.documentDescribes[0] === "SPDXRef-RootPackage", "SBOM_ROOT_DESCRIPTION_INVALID");
  requireCondition(Array.isArray(sbom?.packages) && sbom.packages.length > 0, "SBOM_PACKAGES_EMPTY");
  const canonicalPackages = inventory?.repository?.canonicalNodeLock?.packages;
  requireCondition(Array.isArray(canonicalPackages), "CANONICAL_PACKAGE_SET_MISSING");
  requireCondition(canonicalPackages.length === inventory.conclusions.pnpmComponentCount, "CANONICAL_PACKAGE_COUNT_MISMATCH");
  const expectedPackages = new Map();
  for (const item of canonicalPackages) {
    requireCondition(typeof item?.name === "string" && item.name.length > 0 && typeof item?.version === "string" && item.version.length > 0, "CANONICAL_PACKAGE_INVALID");
    const key = `${item.name}@${item.version}`;
    requireCondition(!expectedPackages.has(key), "CANONICAL_PACKAGE_DUPLICATE");
    expectedPackages.set(key, canonicalPurl(item.name, item.version));
  }
  requireCondition(sbom.packages.length === expectedPackages.size + 1, "SBOM_PACKAGE_COUNT_MISMATCH");
  const rootPackage = sbom.packages.find(item => item?.SPDXID === "SPDXRef-RootPackage");
  requireCondition(rootPackage?.name === "hrb-engine", "SBOM_ROOT_PACKAGE_INVALID");
  const spdxIds = new Set();
  const observedPackages = new Map();
  for (const item of sbom.packages) {
    requireCondition(typeof item?.SPDXID === "string" && item.SPDXID.length > 0, "SBOM_PACKAGE_SPDX_ID_INVALID");
    requireCondition(!spdxIds.has(item.SPDXID), "SBOM_PACKAGE_SPDX_ID_DUPLICATE");
    spdxIds.add(item.SPDXID);
    if (item.SPDXID === "SPDXRef-RootPackage") continue;
    requireCondition(typeof item?.name === "string" && typeof item?.versionInfo === "string", "SBOM_PACKAGE_IDENTITY_INVALID");
    const key = `${item.name}@${item.versionInfo}`;
    requireCondition(!observedPackages.has(key), "SBOM_PACKAGE_DUPLICATE");
    const purls = (item.externalRefs ?? [])
      .filter(ref => ref?.referenceCategory === "PACKAGE-MANAGER" && ref?.referenceType === "purl")
      .map(ref => ref.referenceLocator);
    requireCondition(purls.length === 1 && purls[0] === expectedPackages.get(key), "SBOM_PACKAGE_PURL_MISMATCH");
    observedPackages.set(key, purls[0]);
  }
  requireCondition(observedPackages.size === expectedPackages.size, "SBOM_PACKAGE_SET_MISMATCH");

  return {
    status: "PASS",
    candidateSha: inventory.sourceSha,
    observedAt: runtime.observedAt,
    hostIdSha256: runtime.hostIdSha256,
    lockfileSha256,
    runtimeSha256,
    probeChallenge: runtime.probeChallenge,
    logicalCpu: runtime.cpu.logicalCount,
    memoryBytes: runtime.memory.totalBytes,
    diskCount: runtime.disks.length,
    containerTotal: runtime.containers.length,
    containerRunning: running,
    gpuStatus: runtime.gpuProbe.status,
    sbomPackages: sbom.packages.length,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const inventoryPath = process.argv[2];
  const sbomPath = process.argv[3];
  if (!inventoryPath || !sbomPath) {
    process.stderr.write("Usage: EXPECTED_CANDIDATE_SHA=<40-hex> EXPECTED_HOST_ID_SHA256=<64-hex> EXPECTED_LOCKFILE_SHA256=<64-hex> EXPECTED_RUNTIME_SHA256=<64-hex> EXPECTED_PROBE_CHALLENGE=<64-lower-hex> verify-server-asset-receipt.mjs <asset-inventory.json> <sbom.spdx.json>\n");
    process.exitCode = 2;
  } else {
    try {
      const inventory = JSON.parse(readFileSync(inventoryPath, "utf8"));
      const sbom = JSON.parse(readFileSync(sbomPath, "utf8"));
      const result = validateServerAssetReceipt(inventory, sbom, {
        expectedCandidateSha: process.env.EXPECTED_CANDIDATE_SHA,
        expectedHostIdSha256: process.env.EXPECTED_HOST_ID_SHA256,
        expectedLockfileSha256: process.env.EXPECTED_LOCKFILE_SHA256,
        expectedRuntimeSha256: process.env.EXPECTED_RUNTIME_SHA256,
        expectedProbeChallenge: process.env.EXPECTED_PROBE_CHALLENGE,
      });
      process.stdout.write(`${JSON.stringify(result)}\n`);
    } catch (error) {
      process.stderr.write(`${error.code ?? "RECEIPT_INVALID"}: ${error.message}\n`);
      process.exitCode = 1;
    }
  }
}

