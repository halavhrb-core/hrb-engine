import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

const verifier = fileURLToPath(
  new URL("./verify-onboarding-acceptance-manifest.mjs", import.meta.url),
);
const SOURCE_SHA = "0123456789abcdef0123456789abcdef01234567";
const OTHER_SHA = "89abcdef0123456789abcdef0123456789abcdef";

const sha256 = value => createHash("sha256").update(value).digest("hex");

function runFixture(mutate, expectedSha = SOURCE_SHA) {
  const directory = mkdtempSync(path.join(tmpdir(), "hrb-onboarding-manifest-"));
  const output = path.join(directory, "dist-onboarding");
  const sourceFile = path.join(output, "source/server/onboarding/app.ts");
  const artifactFile = path.join(output, "server.mjs");
  mkdirSync(path.dirname(sourceFile), { recursive: true });
  writeFileSync(sourceFile, "export const isolated = true;\n");
  writeFileSync(artifactFile, "export const preview = true;\n");

  const manifest = {
    scope: "REGISTRATION_AND_INITIAL_SETUP",
    sourceSha: SOURCE_SHA,
    builtAt: "2026-10-22T00:00:00.000Z",
    sourceFiles: [
      {
        path: "server/onboarding/app.ts",
        sha256: sha256("export const isolated = true;\n"),
      },
    ],
    artifacts: [
      {
        path: "server.mjs",
        sha256: sha256("export const preview = true;\n"),
      },
    ],
    excludedRuntimeInputs: [
      "server/routers.ts",
      "server/_core/index.ts",
      "server/evidence/worker.ts",
      "client/src/App.tsx",
      "client/src/components/InstitutionOperations.tsx",
      "client/src/pages/SubscriberDashboard.tsx",
      "client/src/pages/ActivationJourneyPage.tsx",
    ],
    acceptance: "NOT_ACCEPTED",
    databaseMigrationClosureVerified: false,
    dependencyLockVerified: false,
    licenseScopeExclusions: {
      packages: [
        "@builder.io/jsx-loc-internals",
        "@builder.io/vite-plugin-jsx-loc",
        "@n8n/chat",
        "vite-plugin-manus-runtime",
      ],
      observedServerExternalPackages: ["express"],
      observedClientBundledPackages: ["react"],
      status: "ARTIFACT_INPUT_GATE_ENFORCED_NOT_ACCEPTED",
    },
    sessionBoundary: {
      cookie: "hrb_onboarding_session",
      secretSource: "ONBOARDING_SESSION_SECRET",
      platformSecretReuseDenied: true,
      status: "CODE_GATE_ENFORCED_RUNTIME_ACCEPTANCE_PENDING",
    },
    physicalCameraVerified: false,
    providerAcceptanceVerified: false,
  };

  mutate?.({ manifest, output, sourceFile, artifactFile });
  const manifestPath = path.join(output, "acceptance-manifest.json");
  writeFileSync(manifestPath, JSON.stringify(manifest));
  try {
    return spawnSync(process.execPath, [verifier, manifestPath, expectedSha], {
      encoding: "utf8",
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function expectFailure(mutate, code, expectedSha) {
  const result = runFixture(mutate, expectedSha);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr + result.stdout, new RegExp(code));
}

test("accepts a same-SHA manifest whose source and artifact hashes match", () => {
  const result = runFixture();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /ONBOARDING_ACCEPTANCE_MANIFEST=PASS/);
});

test("rejects a manifest from another commit", () => {
  expectFailure(undefined, "ONBOARDING_SOURCE_SHA_MISMATCH", OTHER_SHA);
});

test("rejects an unverified source SHA", () => {
  expectFailure(({ manifest }) => {
    manifest.sourceSha = "UNCOMMITTED";
  }, "ONBOARDING_SOURCE_SHA_UNVERIFIED");
});

test("rejects an expanded or mislabeled scope", () => {
  expectFailure(({ manifest }) => {
    manifest.scope = "FULL_PLATFORM";
  }, "ONBOARDING_SCOPE_INVALID");
});

test("rejects a false acceptance claim", () => {
  expectFailure(({ manifest }) => {
    manifest.acceptance = "ACCEPTED";
  }, "ONBOARDING_FALSE_ACCEPTANCE_CLAIM");
});

test("rejects source path traversal", () => {
  expectFailure(({ manifest }) => {
    manifest.sourceFiles[0].path = "../outside.ts";
  }, "ONBOARDING_SOURCE_PATH_INVALID");
});

test("rejects a source file changed after its receipt was computed", () => {
  expectFailure(({ sourceFile }) => {
    writeFileSync(sourceFile, "tampered\n");
  }, "ONBOARDING_SOURCE_HASH_MISMATCH");
});

test("rejects an unreviewed package observed in the client artifact", () => {
  expectFailure(({ manifest }) => {
    manifest.licenseScopeExclusions.observedClientBundledPackages.push("@n8n/chat");
  }, "ONBOARDING_UNREVIEWED_CLIENT_PACKAGE_OBSERVED");
});

test("rejects session-boundary drift", () => {
  expectFailure(({ manifest }) => {
    manifest.sessionBoundary.cookie = "app_session_id";
  }, "ONBOARDING_SESSION_BOUNDARY_INVALID");
});

test("rejects missing artifact evidence", () => {
  expectFailure(({ manifest }) => {
    manifest.artifacts = [];
  }, "ONBOARDING_ARTIFACT_EVIDENCE_EMPTY");
});

test("rejects a runtime claim without runtime evidence", () => {
  expectFailure(({ manifest }) => {
    manifest.physicalCameraVerified = true;
  }, "ONBOARDING_UNVERIFIED_RUNTIME_CLAIM");
});
