#!/usr/bin/env node

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SHA40 = /^[0-9a-f]{40}$/;
const SHA256 = /^[0-9a-f]{64}$/;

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

export function validateServerAssetReceipt(inventory, sbom, options = {}) {
  const nowMs = options.nowMs ?? Date.now();
  const maxAgeMs = options.maxAgeMs ?? 24 * 60 * 60 * 1000;
  const expectedCandidateSha = typeof options.expectedCandidateSha === "string"
    ? options.expectedCandidateSha.toLowerCase()
    : null;
  const expectedHostIdSha256 = typeof options.expectedHostIdSha256 === "string"
    ? options.expectedHostIdSha256.toLowerCase()
    : null;

  requireCondition(SHA40.test(expectedCandidateSha ?? ""), "EXPECTED_CANDIDATE_SHA_INVALID");
  requireCondition(SHA256.test(expectedHostIdSha256 ?? ""), "EXPECTED_HOST_ID_INVALID");
  requireCondition(inventory?.schemaVersion === 1, "SCHEMA_VERSION_UNSUPPORTED");
  requireCondition(inventory?.generator === "scripts/collect-asset-inventory.mjs", "GENERATOR_UNTRUSTED");
  requireCondition(SHA40.test(inventory?.sourceSha ?? ""), "CANDIDATE_SHA_INVALID");
  requireCondition(inventory.sourceSha.toLowerCase() === expectedCandidateSha, "CANDIDATE_SHA_MISMATCH");
  const generatedAt = requireRecent(inventory.generatedAt, nowMs, maxAgeMs, "GENERATED_AT");

  const runtime = inventory?.runtime;
  requireCondition(runtime?.source === "AUTHORIZED_HOST_RUNTIME_PROBE", "RUNTIME_SOURCE_UNVERIFIED");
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

  const lockfiles = inventory?.repository?.lockfiles;
  requireCondition(Array.isArray(lockfiles) && lockfiles.some(item => item.path === "pnpm-lock.yaml" && SHA256.test(item.sha256 ?? "")), "CANONICAL_LOCK_DIGEST_MISSING");
  requireCondition(inventory?.resourceBudget?.status === "OBSERVED_REQUIRES_OPERATOR_REVIEW", "RESOURCE_BUDGET_NOT_OBSERVED");

  requireCondition(sbom?.spdxVersion === "SPDX-2.3", "SBOM_VERSION_INVALID");
  requireCondition(sbom?.name === `hrb-engine-${inventory.sourceSha.slice(0, 12)}`, "SBOM_SOURCE_SHA_MISMATCH");
  requireCondition(Array.isArray(sbom?.packages) && sbom.packages.length > 0, "SBOM_PACKAGES_EMPTY");
  requireCondition(sbom.packages.length === inventory.conclusions.pnpmComponentCount + 1, "SBOM_PACKAGE_COUNT_MISMATCH");

  return {
    status: "PASS",
    candidateSha: inventory.sourceSha,
    observedAt: runtime.observedAt,
    hostIdSha256: runtime.hostIdSha256,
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
    process.stderr.write("Usage: EXPECTED_CANDIDATE_SHA=<40-hex> EXPECTED_HOST_ID_SHA256=<64-hex> verify-server-asset-receipt.mjs <asset-inventory.json> <sbom.spdx.json>\n");
    process.exitCode = 2;
  } else {
    try {
      const inventory = JSON.parse(readFileSync(inventoryPath, "utf8"));
      const sbom = JSON.parse(readFileSync(sbomPath, "utf8"));
      const result = validateServerAssetReceipt(inventory, sbom, {
        expectedCandidateSha: process.env.EXPECTED_CANDIDATE_SHA,
        expectedHostIdSha256: process.env.EXPECTED_HOST_ID_SHA256,
      });
      process.stdout.write(`${JSON.stringify(result)}\n`);
    } catch (error) {
      process.stderr.write(`${error.code ?? "RECEIPT_INVALID"}: ${error.message}\n`);
      process.exitCode = 1;
    }
  }
}
