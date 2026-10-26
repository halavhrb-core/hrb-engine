#!/usr/bin/env node

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildSbomLicenseEvidence, normalizeLicenseClaim } from "./sbom-license-evidence.mjs";
import { buildComponentConsumerIndex } from "./component-consumer-index.mjs";

const EXCLUDED_ROOTS = new Set([".git", "node_modules", "data", "dist", "artifacts"]);
const ARCHIVED_PREFIXES = ["docs/consolidation/source-variants/", "sources/"];

function sha256(content) {
  return createHash("sha256").update(content).digest("hex");
}

function readText(root, relativePath) {
  const filePath = path.join(root, relativePath);
  return existsSync(filePath) ? readFileSync(filePath, "utf8") : null;
}

function walk(root, current = "") {
  const directory = path.join(root, current);
  if (!existsSync(directory)) return [];
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (!current && EXCLUDED_ROOTS.has(entry.name)) continue;
    const relativePath = path.posix.join(current.replaceAll(path.sep, "/"), entry.name);
    if (entry.isDirectory()) files.push(...walk(root, relativePath));
    else if (entry.isFile()) files.push(relativePath);
  }
  return files.sort();
}

function parsePnpmPackageId(raw) {
  const withoutPeers = raw.replace(/\(.+$/, "");
  const splitAt = withoutPeers.lastIndexOf("@");
  if (splitAt <= 0) return null;
  const name = withoutPeers.slice(0, splitAt);
  const version = withoutPeers.slice(splitAt + 1);
  if (!name || !version || /^(file:|link:|workspace:)/.test(version)) return null;
  return { name, version };
}

export function parsePnpmLock(content) {
  const lockfileVersion = content.match(/^lockfileVersion:\s*['"]?([^'"\n]+)/m)?.[1] ?? "UNKNOWN";
  const sectionCounts = { importers: 0, packages: 0, snapshots: 0 };
  const packages = [];
  let section = null;
  for (const line of content.split("\n")) {
    const sectionMatch = line.match(/^(importers|packages|snapshots):\s*$/);
    if (sectionMatch) {
      section = sectionMatch[1];
      continue;
    }
    // A package/importer key is indented by exactly two spaces. Nested YAML
    // maps (peerDependencies, engines, cpu, etc.) must never become components.
    const entry = line.match(/^ {2}(?! )(['"]?)(.+?)\1:\s*$/);
    if (!entry || !section) continue;
    sectionCounts[section] += 1;
    if (section === "packages") {
      const parsed = parsePnpmPackageId(entry[2]);
      if (parsed) packages.push(parsed);
    }
  }
  const unique = [...new Map(packages.map(item => [`${item.name}@${item.version}`, item])).values()]
    .sort((a, b) => `${a.name}@${a.version}`.localeCompare(`${b.name}@${b.version}`));
  return { lockfileVersion, sectionCounts, packages: unique };
}

function packageLockName(packagePath) {
  if (!packagePath) return null;
  const marker = "node_modules/";
  const offset = packagePath.lastIndexOf(marker);
  return offset >= 0 ? packagePath.slice(offset + marker.length) : null;
}

export function analyzePackageLocks(manifest, npmLock, pnpmLockText) {
  const drift = [];
  const rootLock = npmLock?.packages?.[""] ?? {};
  for (const kind of ["dependencies", "devDependencies"]) {
    for (const [name, specifier] of Object.entries(manifest[kind] ?? {})) {
      const npmSpecifier = rootLock[kind]?.[name] ?? null;
      if (npmSpecifier !== specifier) drift.push({ kind, name, manifest: specifier, package_lock: npmSpecifier });
    }
  }
  const licensesByPackage = new Map();
  const licenseCounts = {};
  for (const [packagePath, metadata] of Object.entries(npmLock?.packages ?? {})) {
    const name = packageLockName(packagePath);
    if (!name || !metadata.version) continue;
    const license = metadata.license ?? "NOASSERTION";
    licenseCounts[license] = (licenseCounts[license] ?? 0) + 1;
    const key = `${name}@${metadata.version}`;
    if (!licensesByPackage.has(key)) licensesByPackage.set(key, license);
  }
  return {
    pnpm: parsePnpmLock(pnpmLockText),
    npm: {
      lockfileVersion: npmLock?.lockfileVersion ?? null,
      packageCount: Math.max(0, Object.keys(npmLock?.packages ?? {}).length - 1),
      directDependencyDrift: drift,
      staleForCanonicalBuild: drift.length > 0,
      licenseCounts,
    },
    licensesByPackage,
  };
}

function classifyImage(image) {
  if (image.includes("@sha256:")) return "DIGEST_PINNED";
  if (/:latest(?:$|\s)/.test(image) || !image.includes(":")) return "MUTABLE_OR_IMPLICIT_LATEST";
  return "TAG_PINNED_NOT_IMMUTABLE";
}

export function parseCompose(relativePath, content) {
  const lines = content.split("\n");
  const services = [];
  let inServices = false;
  let current = null;
  for (const line of lines) {
    if (/^services:\s*$/.test(line)) {
      inServices = true;
      continue;
    }
    if (inServices && /^\S/.test(line) && !/^services:/.test(line)) break;
    if (!inServices) continue;
    const service = line.match(/^ {2}([A-Za-z0-9_.-]+):\s*(?:&\S+)?\s*$/);
    if (service) {
      current = { name: service[1], image: null, build: false, limits: { memory: null, cpus: null, pids: null } };
      services.push(current);
      continue;
    }
    if (!current) continue;
    const image = line.match(/^ {4}image:\s*['"]?([^'"\s]+)['"]?\s*$/);
    if (image) current.image = { value: image[1], pinning: classifyImage(image[1]) };
    if (/^ {4}build:\s*/.test(line)) current.build = true;
    const mem = line.match(/^ {4}mem_limit:\s*['"]?([^'"\s]+)['"]?/);
    const cpus = line.match(/^ {4}cpus:\s*['"]?([^'"\s]+)['"]?/);
    const pids = line.match(/^ {4}pids_limit:\s*['"]?([^'"\s]+)['"]?/);
    if (mem) current.limits.memory = mem[1];
    if (cpus) current.limits.cpus = cpus[1];
    if (pids) current.limits.pids = pids[1];
  }
  return { file: relativePath, services };
}

function parseDockerfile(relativePath, content) {
  const bases = [...content.matchAll(/^FROM\s+([^\s]+)(?:\s+AS\s+\S+)?/gim)].map(match => ({
    image: match[1],
    pinning: classifyImage(match[1]),
  }));
  return { file: relativePath, bases };
}

function manifestRecord(root, relativePath) {
  const content = readText(root, relativePath);
  const parsed = JSON.parse(content);
  return {
    path: relativePath,
    scope: ARCHIVED_PREFIXES.some(prefix => relativePath.startsWith(prefix)) ? "ARCHIVED_SOURCE" : "ACTIVE",
    name: parsed.name ?? null,
    version: parsed.version ?? null,
    license: parsed.license ?? "NOASSERTION",
    runtimeDependencies: Object.keys(parsed.dependencies ?? {}).length,
    developmentDependencies: Object.keys(parsed.devDependencies ?? {}).length,
  };
}

function safeCommand(command, args) {
  const result = spawnSync(command, args, { encoding: "utf8", timeout: 8000, windowsHide: true });
  if (result.error || result.status !== 0) return null;
  return result.stdout.trim();
}

export function collectRuntimeSnapshot() {
  const interfaces = os.networkInterfaces();
  const interfaceSummary = Object.entries(interfaces).map(([name, addresses]) => ({
    name,
    addressCount: addresses?.length ?? 0,
    internalCount: (addresses ?? []).filter(item => item.internal).length,
    externalCount: (addresses ?? []).filter(item => !item.internal).length,
  }));
  const diskRaw = safeCommand("df", ["-Pk"]);
  const disks = diskRaw ? diskRaw.split("\n").slice(1).map(line => line.trim().split(/\s+/)).filter(parts => parts.length >= 6).map(parts => ({
    filesystem: parts[0],
    totalKiB: Number(parts[1]),
    usedKiB: Number(parts[2]),
    availableKiB: Number(parts[3]),
    capacity: parts[4],
    mount: parts.slice(5).join(" "),
  })) : [];
  const dockerRows = safeCommand("docker", ["ps", "--format", "{{json .}}"]);
  const containers = dockerRows ? dockerRows.split("\n").filter(Boolean).map(line => JSON.parse(line)).map(row => ({
    id: row.ID,
    image: row.Image,
    name: row.Names,
    state: row.State,
    status: row.Status,
  })) : [];
  const gpuRows = safeCommand("nvidia-smi", ["--query-gpu=name,memory.total,driver_version", "--format=csv,noheader"]);
  return {
    observedAt: new Date().toISOString(),
    platform: os.platform(),
    architecture: os.arch(),
    cpu: { logicalCount: os.cpus().length, models: [...new Set(os.cpus().map(cpu => cpu.model))], loadAverage: os.loadavg() },
    memory: { totalBytes: os.totalmem(), freeBytes: os.freemem() },
    networkInterfaces: interfaceSummary,
    disks,
    gpu: gpuRows ? gpuRows.split("\n").filter(Boolean) : [],
    tools: {
      node: process.version,
      python: safeCommand("python3", ["--version"]),
      docker: safeCommand("docker", ["--version"]),
      podman: safeCommand("podman", ["--version"]),
      ffmpeg: safeCommand("ffmpeg", ["-version"])?.split("\n")[0] ?? null,
    },
    containers,
    privacy: "No environment values, command lines, IP addresses, credentials, or mounted-file contents are collected.",
  };
}

function spdxDocument(rootManifest, pnpmPackages, licensesByPackage, sourceSha, generatedAt) {
  const rootId = "SPDXRef-RootPackage";
  const packages = [{
    SPDXID: rootId,
    name: rootManifest.name ?? "hrb-engine",
    versionInfo: rootManifest.version ?? "NOASSERTION",
    downloadLocation: "NOASSERTION",
    filesAnalyzed: false,
    licenseConcluded: rootManifest.license ?? "NOASSERTION",
    licenseDeclared: rootManifest.license ?? "NOASSERTION",
  }];
  pnpmPackages.forEach((item, index) => {
    const license = normalizeLicenseClaim(licensesByPackage.get(`${item.name}@${item.version}`)).declared;
    packages.push({
      SPDXID: `SPDXRef-Package-${String(index + 1).padStart(5, "0")}`,
      name: item.name,
      versionInfo: item.version,
      downloadLocation: "NOASSERTION",
      filesAnalyzed: false,
      licenseConcluded: license,
      licenseDeclared: license,
      externalRefs: [{ referenceCategory: "PACKAGE-MANAGER", referenceType: "purl", referenceLocator: `pkg:npm/${encodeURIComponent(item.name)}@${item.version}` }],
    });
  });
  return {
    spdxVersion: "SPDX-2.3",
    dataLicense: "CC0-1.0",
    SPDXID: "SPDXRef-DOCUMENT",
    name: `hrb-engine-${sourceSha.slice(0, 12)}`,
    documentNamespace: `https://hrb.it.com/spdx/hrb-engine/${sourceSha}`,
    creationInfo: { created: generatedAt, creators: ["Tool: scripts/collect-asset-inventory.mjs"] },
    documentDescribes: [rootId],
    packages,
  };
}

export function buildInventory(root, options = {}) {
  const files = walk(root);
  const packageJsonPaths = files.filter(file => file.endsWith("package.json"));
  const lockfiles = files.filter(file => /(^|\/)(pnpm-lock\.yaml|package-lock\.json|yarn\.lock)$/.test(file)).map(file => ({
    path: file,
    scope: ARCHIVED_PREFIXES.some(prefix => file.startsWith(prefix)) ? "ARCHIVED_SOURCE" : "ACTIVE",
    bytes: statSync(path.join(root, file)).size,
    sha256: sha256(readFileSync(path.join(root, file))),
  }));
  const rootManifestText = readText(root, "package.json");
  const pnpmLockText = readText(root, "pnpm-lock.yaml");
  if (!rootManifestText || !pnpmLockText) throw new Error("package.json and pnpm-lock.yaml are required");
  const rootManifest = JSON.parse(rootManifestText);
  const npmLockText = readText(root, "package-lock.json");
  const npmLock = npmLockText ? JSON.parse(npmLockText) : null;
  const lockAnalysis = analyzePackageLocks(rootManifest, npmLock, pnpmLockText);
  const sbomLicenseEvidence = buildSbomLicenseEvidence(lockAnalysis.pnpm.packages, lockAnalysis.licensesByPackage);
  const componentConsumerIndex = buildComponentConsumerIndex({
    manifest: rootManifest,
    pnpmPackages: lockAnalysis.pnpm.packages,
    licensesByPackage: lockAnalysis.licensesByPackage,
    files,
    readText: relativePath => readText(root, relativePath),
  });
  const composeFiles = files.filter(file => {
    if (ARCHIVED_PREFIXES.some(prefix => file.startsWith(prefix)) || file.includes(".bak-")) return false;
    return /(^|\/)(docker-compose(?:\.[^/]+)?\.ya?ml|compose\.ya?ml)$/.test(file);
  });
  const dockerfiles = files.filter(file => !ARCHIVED_PREFIXES.some(prefix => file.startsWith(prefix)) && /(^|\/)Dockerfile(?:\.[^/]+)?$/.test(file));
  const compose = composeFiles.map(file => parseCompose(file, readText(root, file)));
  const containers = compose.flatMap(item => item.services.map(service => ({ ...service, composeFile: item.file })));
  const unbounded = containers.filter(service => !service.limits.memory || !service.limits.cpus).map(service => `${service.composeFile}:${service.name}`);
  const mutableImages = containers.filter(service => service.image?.pinning !== "DIGEST_PINNED").map(service => ({ service: `${service.composeFile}:${service.name}`, ...service.image }));
  const generatedAt = options.generatedAt ?? new Date().toISOString();
  const sourceSha = options.sourceSha ?? process.env.GITHUB_SHA ?? "UNVERIFIED_LOCAL_SOURCE";
  const componentIndex = {
    schemaVersion: 1,
    generatedAt,
    sourceSha,
    generator: "scripts/collect-asset-inventory.mjs",
    ...componentConsumerIndex,
  };
  const inventory = {
    schemaVersion: 1,
    generatedAt,
    sourceSha,
    generator: "scripts/collect-asset-inventory.mjs",
    repository: {
      manifests: packageJsonPaths.map(file => manifestRecord(root, file)),
      lockfiles,
      canonicalNodeLock: { path: "pnpm-lock.yaml", packageManager: rootManifest.packageManager ?? null, ...lockAnalysis.pnpm },
      alternateNpmLock: lockAnalysis.npm,
      sbomLicenseEvidence,
      componentConsumerIndex,
      pythonRequirements: {
        production: (readText(root, "requirements.txt") ?? "").split("\n").filter(line => line.trim() && !line.trim().startsWith("#")).length,
        development: (readText(root, "requirements-dev.txt") ?? "").split("\n").filter(line => line.trim() && !line.trim().startsWith("#") && !line.trim().startsWith("-r")).length,
      },
    },
    containers: {
      compose,
      dockerfiles: dockerfiles.map(file => parseDockerfile(file, readText(root, file))),
      findings: { unboundedServices: unbounded, mutableOrTagOnlyImages: mutableImages },
    },
    runtime: options.includeRuntime ? collectRuntimeSnapshot() : {
      status: "UNVERIFIED",
      reason: "Run with --runtime on the authorized HRB705 host; repository inspection cannot prove CPU, RAM, GPU, disk, network, running containers, or installed runtime versions.",
    },
    resourceBudget: {
      status: options.includeRuntime ? "OBSERVED_REQUIRES_OPERATOR_REVIEW" : "PROVISIONAL_BLOCKED_ON_LIVE_INVENTORY",
      admissionRules: [
        "Do not add the OpenTelemetry Collector until live CPU/RAM/disk headroom is captured.",
        "Set explicit CPU, memory and PID limits for every production service before capacity acceptance.",
        "Keep telemetry disabled by default; validate a bounded canary and rollback before production enablement.",
        "Retain no request bodies, credentials, tenant identifiers, customer data or raw network addresses in telemetry.",
      ],
      proposedCollectorCanaryCeilings: { cpus: 0.25, memoryMiB: 256, pids: 128, persistentQueueMiB: 1024 },
      acceptance: ["No sustained host memory pressure", "No material p95 regression", "Queue remains bounded during collector outage", "Rollback disables export without application restart loop"],
    },
    vulnerabilityEvidence: {
      node: "Generated separately by pnpm audit --prod --audit-level=high in CI; this generator does not claim an audit result.",
      python: "Existing HRB Security CI runs pip-audit against requirements.txt.",
      images: "UNVERIFIED: container image vulnerability scanning is not present in the inspected workflows.",
    },
    conclusions: {
      packageLockDrift: lockAnalysis.npm.directDependencyDrift.length,
      pnpmComponentCount: lockAnalysis.pnpm.packages.length,
      sbomNoAssertionCount: sbomLicenseEvidence.noAssertionCount,
      sbomLicenseEvidenceComplete: sbomLicenseEvidence.noAssertionCount === 0,
      directComponentCount: componentConsumerIndex.coverage.directComponents,
      directComponentConsumerEvidenceComplete: componentConsumerIndex.coverage.withoutProvenConsumer === 0,
      directComponentTestEvidenceComplete: componentConsumerIndex.coverage.withoutDirectTestEvidence === 0,
      directComponentLicenseEvidenceComplete: componentConsumerIndex.coverage.withoutAssertedLicense === 0,
      productionResourceLimitsComplete: unbounded.length === 0,
      immutableImagePinsComplete: mutableImages.length === 0,
    },
  };
  const spdx = spdxDocument(rootManifest, lockAnalysis.pnpm.packages, lockAnalysis.licensesByPackage, sourceSha, generatedAt);
  return { inventory, spdx, componentIndex };
}

function atomicWrite(filePath, value) {
  mkdirSync(path.dirname(filePath), { recursive: true });
  const temporary = `${filePath}.tmp-${process.pid}`;
  writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  renameSync(temporary, filePath);
}

function parseArgs(argv) {
  const options = { root: process.cwd(), output: "artifacts/asset-inventory.json", sbom: "artifacts/sbom.spdx.json", componentIndex: "artifacts/component-consumer-index.json", includeRuntime: false };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--runtime") options.includeRuntime = true;
    else if (argument === "--root") options.root = path.resolve(argv[++index]);
    else if (argument === "--output") options.output = argv[++index];
    else if (argument === "--sbom") options.sbom = argv[++index];
    else if (argument === "--component-index") options.componentIndex = argv[++index];
    else throw new Error(`Unknown argument: ${argument}`);
  }
  return options;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const options = parseArgs(process.argv.slice(2));
  const sourceSha = process.env.GITHUB_SHA ?? "UNVERIFIED_LOCAL_SOURCE";
  const generatedAt = process.env.SOURCE_DATE_EPOCH ? new Date(Number(process.env.SOURCE_DATE_EPOCH) * 1000).toISOString() : new Date().toISOString();
  const { inventory, spdx, componentIndex } = buildInventory(options.root, { includeRuntime: options.includeRuntime, sourceSha, generatedAt });
  atomicWrite(path.resolve(options.root, options.output), inventory);
  atomicWrite(path.resolve(options.root, options.sbom), spdx);
  atomicWrite(path.resolve(options.root, options.componentIndex), componentIndex);
  process.stdout.write(`${JSON.stringify({ sourceSha, inventory: options.output, sbom: options.sbom, componentIndex: options.componentIndex, components: inventory.conclusions.pnpmComponentCount, directComponents: componentIndex.coverage.directComponents, packageLockDrift: inventory.conclusions.packageLockDrift, unboundedServices: inventory.containers.findings.unboundedServices.length, mutableImages: inventory.containers.findings.mutableOrTagOnlyImages.length, sbomNoAssertionCount: inventory.conclusions.sbomNoAssertionCount })}\n`);
}
