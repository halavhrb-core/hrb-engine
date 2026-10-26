import assert from "node:assert/strict";
import test from "node:test";
import { buildComponentConsumerIndex } from "./component-consumer-index.mjs";

function build(overrides = {}) {
  const content = overrides.content ?? {};
  return buildComponentConsumerIndex({
    manifest: overrides.manifest ?? { dependencies: {}, devDependencies: {}, scripts: {} },
    pnpmPackages: overrides.pnpmPackages ?? [],
    licensesByPackage: overrides.licensesByPackage ?? new Map(),
    files: overrides.files ?? Object.keys(content),
    readText: file => content[file] ?? null,
  });
}

test("maps a scoped subpath import to its declared package", () => {
  const result = build({
    manifest: { dependencies: { "@scope/pkg": "^1.0.0" } },
    pnpmPackages: [{ name: "@scope/pkg", version: "1.2.0" }],
    licensesByPackage: new Map([["@scope/pkg@1.2.0", "MIT"]]),
    content: { "src/app.ts": 'import x from "@scope/pkg/subpath";' },
  });
  assert.deepEqual(result.components[0].consumerEvidence, ["src/app.ts"]);
  assert.equal(result.components[0].licenseStatus, "ASSERTED_FROM_LOCK_EVIDENCE");
});

test("records a script-only tool consumer without making a runtime claim", () => {
  const result = build({ manifest: { devDependencies: { vite: "^6" }, scripts: { build: "vite build" } } });
  assert.deepEqual(result.components[0].consumerEvidence, ["package.json#scripts.build"]);
  assert.equal(result.components[0].purpose, "INVOKED_BY_CANONICAL_SCRIPT");
  assert.match(result.components[0].customerImpact, /no runtime claim/i);
});

test("ignores comments and archived source variants", () => {
  const result = build({
    manifest: { dependencies: { axios: "^1" } },
    content: { "src/app.ts": '// import axios from "axios";', "sources/old.ts": 'import axios from "axios";' },
  });
  assert.equal(result.components[0].consumerStatus, "UNPROVEN");
});

test("preserves unknown license and installed state", () => {
  const result = build({ manifest: { dependencies: { zod: "^4" } }, pnpmPackages: [{ name: "zod", version: "4.1.0" }] });
  assert.deepEqual(result.components[0].licenseClaims, ["NOASSERTION"]);
  assert.equal(result.components[0].installedStatus, "NOT_MEASURED_REPOSITORY_ONLY");
});

test("reports exact direct coverage and transitive SBOM-only count", () => {
  const result = build({
    manifest: { dependencies: { axios: "^1" }, devDependencies: { vitest: "^3" } },
    pnpmPackages: [{ name: "axios", version: "1.0.0" }, { name: "vitest", version: "3.0.0" }, { name: "transitive", version: "2.0.0" }],
    licensesByPackage: new Map([["axios@1.0.0", "MIT"]]),
    content: { "src/app.ts": 'import axios from "axios";', "src/app.test.ts": 'import "vitest";' },
  });
  assert.deepEqual(result.coverage, {
    directComponents: 2, directRuntimeComponents: 1, directDevelopmentComponents: 1,
    withProvenConsumer: 1, withoutProvenConsumer: 1,
    withDirectTestEvidence: 1, withoutDirectTestEvidence: 1,
    withAssertedLicense: 1, withoutAssertedLicense: 1, transitiveSbomOnly: 1,
  });
});

test("sorts components and evidence deterministically", () => {
  const result = build({
    manifest: { dependencies: { zod: "^4", axios: "^1" } },
    content: { "z.ts": 'import "axios";', "a.ts": 'import "axios";' },
  });
  assert.deepEqual(result.components.map(item => item.name), ["axios", "zod"]);
  assert.deepEqual(result.components[0].consumerEvidence, ["a.ts", "z.ts"]);
});
