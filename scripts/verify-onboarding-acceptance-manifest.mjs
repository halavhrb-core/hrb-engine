import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const defaultManifest = fileURLToPath(
  new URL("../dist-onboarding/acceptance-manifest.json", import.meta.url),
);
const manifestPath = path.resolve(process.argv[2] ?? defaultManifest);
const expectedSha = process.argv[3] ?? process.env.GITHUB_SHA;
const outputDirectory = path.dirname(manifestPath);

function fail(code) {
  throw new Error(code);
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    fail("ONBOARDING_ACCEPTANCE_MANIFEST_INVALID");
  }
}

function requireArray(value, code) {
  if (!Array.isArray(value) || value.length === 0) fail(code);
  return value;
}

function safeRelativePath(value) {
  if (typeof value !== "string" || !value || path.isAbsolute(value)) return false;
  const normalized = value.replaceAll("\\", "/");
  return normalized !== ".." && !normalized.startsWith("../") && !normalized.includes("/../");
}

function digest(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

function verifyEntries(entries, directory, prefix) {
  const seen = new Set();
  for (const entry of requireArray(entries, prefix + "_EVIDENCE_EMPTY")) {
    if (!entry || !safeRelativePath(entry.path) || seen.has(entry.path)) {
      fail(prefix + "_PATH_INVALID");
    }
    if (!/^[a-f0-9]{64}$/.test(entry.sha256 ?? "")) {
      fail(prefix + "_HASH_INVALID");
    }
    const file = path.resolve(directory, entry.path);
    const relative = path.relative(directory, file);
    if (!safeRelativePath(relative) || !existsSync(file)) {
      fail(prefix + "_FILE_MISSING");
    }
    if (digest(file) !== entry.sha256) fail(prefix + "_HASH_MISMATCH");
    seen.add(entry.path);
  }
}

const manifest = readJson(manifestPath);
if (manifest.scope !== "REGISTRATION_AND_INITIAL_SETUP") fail("ONBOARDING_SCOPE_INVALID");
if (!/^[a-f0-9]{40}$/.test(manifest.sourceSha ?? "")) fail("ONBOARDING_SOURCE_SHA_UNVERIFIED");
if (expectedSha && manifest.sourceSha !== expectedSha) fail("ONBOARDING_SOURCE_SHA_MISMATCH");
if (!Number.isFinite(Date.parse(manifest.builtAt))) fail("ONBOARDING_BUILD_TIME_INVALID");
if (manifest.acceptance !== "NOT_ACCEPTED") fail("ONBOARDING_FALSE_ACCEPTANCE_CLAIM");

for (const field of [
  "databaseMigrationClosureVerified",
  "dependencyLockVerified",
  "physicalCameraVerified",
  "providerAcceptanceVerified",
]) {
  if (manifest[field] !== false) fail("ONBOARDING_UNVERIFIED_RUNTIME_CLAIM");
}

verifyEntries(manifest.sourceFiles, path.join(outputDirectory, "source"), "ONBOARDING_SOURCE");
verifyEntries(manifest.artifacts, outputDirectory, "ONBOARDING_ARTIFACT");

const excludedRuntimeInputs = new Set(requireArray(
  manifest.excludedRuntimeInputs,
  "ONBOARDING_EXCLUDED_INPUTS_EMPTY",
));
for (const file of [
  "server/routers.ts",
  "server/_core/index.ts",
  "server/evidence/worker.ts",
  "client/src/App.tsx",
  "client/src/components/InstitutionOperations.tsx",
  "client/src/pages/SubscriberDashboard.tsx",
  "client/src/pages/ActivationJourneyPage.tsx",
]) {
  if (!excludedRuntimeInputs.has(file)) fail("ONBOARDING_EXCLUDED_INPUT_MISSING");
  if (manifest.sourceFiles.some(entry => entry.path === file)) {
    fail("ONBOARDING_EXCLUDED_INPUT_OBSERVED");
  }
}

const reviewedPackages = [
  "@builder.io/jsx-loc-internals",
  "@builder.io/vite-plugin-jsx-loc",
  "@n8n/chat",
  "vite-plugin-manus-runtime",
];
const license = manifest.licenseScopeExclusions;
if (!license || license.status !== "ARTIFACT_INPUT_GATE_ENFORCED_NOT_ACCEPTED") {
  fail("ONBOARDING_LICENSE_GATE_STATUS_INVALID");
}
const declaredPackages = new Set(requireArray(
  license.packages,
  "ONBOARDING_LICENSE_PACKAGE_LIST_EMPTY",
));
for (const name of reviewedPackages) {
  if (!declaredPackages.has(name)) fail("ONBOARDING_LICENSE_PACKAGE_MISSING");
  if ((license.observedServerExternalPackages ?? []).includes(name)) {
    fail("ONBOARDING_UNREVIEWED_SERVER_PACKAGE_OBSERVED");
  }
  if ((license.observedClientBundledPackages ?? []).includes(name)) {
    fail("ONBOARDING_UNREVIEWED_CLIENT_PACKAGE_OBSERVED");
  }
}

const session = manifest.sessionBoundary;
if (
  !session ||
  session.cookie !== "hrb_onboarding_session" ||
  session.secretSource !== "ONBOARDING_SESSION_SECRET" ||
  session.platformSecretReuseDenied !== true ||
  session.status !== "CODE_GATE_ENFORCED_RUNTIME_ACCEPTANCE_PENDING"
) {
  fail("ONBOARDING_SESSION_BOUNDARY_INVALID");
}

console.log("ONBOARDING_ACCEPTANCE_MANIFEST=PASS");
