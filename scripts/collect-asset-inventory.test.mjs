import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { buildInventory, parseCompose, parsePnpmLock } from "./collect-asset-inventory.mjs";

function fixture() {
  const root = mkdtempSync(path.join(os.tmpdir(), "hrb-asset-inventory-"));
  writeFileSync(path.join(root, "package.json"), JSON.stringify({
    name: "hrb-fixture",
    version: "1.0.0",
    license: "MIT",
    packageManager: "pnpm@10.4.1",
    dependencies: { axios: "1.20.0", zod: "^4.1.0" },
    devDependencies: { vitest: "4.1.11" },
    scripts: { test: "vitest run" },
  }));
  writeFileSync(path.join(root, "pnpm-lock.yaml"), `lockfileVersion: '9.0'\n\nimporters:\n  .:\n    dependencies:\n      axios:\n        specifier: 1.20.0\n        version: 1.20.0\n\npackages:\n  axios@1.20.0:\n    resolution: {integrity: fixture}\n  zod@4.4.3:\n    resolution: {integrity: fixture}\n\nsnapshots:\n  axios@1.20.0: {}\n  zod@4.4.3: {}\n`);
  writeFileSync(path.join(root, "package-lock.json"), JSON.stringify({
    lockfileVersion: 3,
    packages: {
      "": { dependencies: { axios: "^1.12.0", zod: "^4.1.0" }, devDependencies: {} },
      "node_modules/axios": { version: "1.20.0", license: "MIT" },
      "node_modules/zod": { version: "4.4.3", license: "MIT" },
    },
  }));
  writeFileSync(path.join(root, "requirements.txt"), "fastapi==1.0.0\n");
  writeFileSync(path.join(root, "requirements-dev.txt"), "-r requirements.txt\npytest==9.0.0\n");
  writeFileSync(path.join(root, "Dockerfile"), "FROM node:24-alpine\n");
  writeFileSync(path.join(root, "docker-compose.prod.yml"), `services:\n  api:\n    image: hrb/api:latest\n    environment:\n      SECRET_KEY: do-not-record-this\n  redis:\n    image: redis@sha256:abc\n    mem_limit: 128m\n    cpus: 0.5\nvolumes:\n  data:\n`);
  mkdirSync(path.join(root, "src"));
  writeFileSync(path.join(root, "src", "app.ts"), 'import axios from "axios";\n');
  writeFileSync(path.join(root, "src", "app.test.ts"), 'import { z } from "zod";\nvoid z;\n');
  mkdirSync(path.join(root, "nested"));
  writeFileSync(path.join(root, "nested", "package.json"), JSON.stringify({ name: "nested", version: "1.0.0" }));
  return root;
}

test("pnpm v9 packages are counted and normalized", () => {
  const parsed = parsePnpmLock(`lockfileVersion: '9.0'\npackages:\n  '@scope/pkg@1.2.3':\n    peerDependencies:\n      '@scope/optional-peer': '*'\n  plain@4.5.6(peer@1.0.0):\n    engines: {node: '>=18'}\nsnapshots:\n  plain@4.5.6(peer@1.0.0):\n`);
  assert.equal(parsed.lockfileVersion, "9.0");
  assert.equal(parsed.sectionCounts.packages, 2);
  assert.deepEqual(parsed.packages, [{ name: "@scope/pkg", version: "1.2.3" }, { name: "plain", version: "4.5.6" }]);
});

test("compose parser records assets and limits but never environment values", () => {
  const parsed = parseCompose("compose.yml", `services:\n  api:\n    image: app:latest\n    environment:\n      TOKEN: secret-value\n  cache:\n    image: redis@sha256:abc\n    mem_limit: 128m\n    cpus: 0.5\nvolumes:\n  data:\n`);
  assert.equal(parsed.services.length, 2);
  assert.equal(parsed.services[0].image.pinning, "MUTABLE_OR_IMPLICIT_LATEST");
  assert.equal(parsed.services[1].image.pinning, "DIGEST_PINNED");
  assert.doesNotMatch(JSON.stringify(parsed), /secret-value|TOKEN/);
});

test("inventory and SPDX expose lock drift without claiming live server facts", () => {
  const root = fixture();
  const { inventory, spdx, componentIndex } = buildInventory(root, { sourceSha: "a".repeat(40), generatedAt: "2026-10-14T08:00:00.000Z" });
  assert.equal(inventory.repository.canonicalNodeLock.lockfileVersion, "9.0");
  assert.equal(inventory.conclusions.pnpmComponentCount, 2);
  assert.equal(inventory.conclusions.packageLockDrift, 2);
  assert.equal(inventory.runtime.status, "UNVERIFIED");
  assert.equal(inventory.repository.sbomLicenseEvidence.noAssertionCount, 0);
  assert.equal(inventory.conclusions.sbomLicenseEvidenceComplete, true);
  assert.equal(componentIndex.schemaVersion, 1);
  assert.equal(componentIndex.sourceSha, "a".repeat(40));
  assert.equal(componentIndex.generatedAt, "2026-10-14T08:00:00.000Z");
  assert.deepEqual(componentIndex.coverage, inventory.repository.componentConsumerIndex.coverage);
  assert.equal(inventory.repository.componentConsumerIndex.coverage.directComponents, 3);
  assert.equal(inventory.repository.componentConsumerIndex.coverage.withProvenConsumer, 2);
  assert.equal(inventory.repository.componentConsumerIndex.coverage.withoutProvenConsumer, 1);
  assert.equal(inventory.repository.componentConsumerIndex.coverage.withDirectTestEvidence, 1);
  assert.equal(inventory.repository.componentConsumerIndex.coverage.withoutAssertedLicense, 1);
  assert.equal(inventory.repository.componentConsumerIndex.coverage.transitiveSbomOnly, 0);
  assert.equal(inventory.conclusions.directComponentConsumerEvidenceComplete, false);
  assert.equal(inventory.conclusions.directComponentTestEvidenceComplete, false);
  assert.equal(inventory.conclusions.directComponentLicenseEvidenceComplete, false);
  assert.equal(inventory.containers.findings.unboundedServices.length, 1);
  assert.equal(spdx.spdxVersion, "SPDX-2.3");
  assert.equal(spdx.packages.length, 3);
  assert.doesNotMatch(JSON.stringify(inventory), /do-not-record-this|127\.0\.0\.1/);
});
