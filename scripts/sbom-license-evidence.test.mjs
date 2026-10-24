import assert from "node:assert/strict";
import test from "node:test";
import { buildSbomLicenseEvidence, normalizeLicenseClaim } from "./sbom-license-evidence.mjs";

test("missing metadata remains NOASSERTION", () => {
  assert.deepEqual(normalizeLicenseClaim(undefined), {
    declared: "NOASSERTION",
    sourceValue: null,
    status: "MISSING_ALTERNATE_LOCK_METADATA",
  });
});

test("license-file references never become SPDX license expressions", () => {
  assert.deepEqual(normalizeLicenseClaim("SEE LICENSE IN LICENSE.md"), {
    declared: "NOASSERTION",
    sourceValue: "SEE LICENSE IN LICENSE.md",
    status: "LICENSE_FILE_REVIEW_REQUIRED",
  });
  assert.equal(normalizeLicenseClaim("MIT OR SEE LICENSE IN FEEL-FREE.md").declared, "NOASSERTION");
});

test("ordinary lock declarations are preserved but explicitly unverified", () => {
  assert.deepEqual(normalizeLicenseClaim("MIT OR Apache-2.0"), {
    declared: "MIT OR Apache-2.0",
    sourceValue: "MIT OR Apache-2.0",
    status: "LOCK_DECLARATION_PRESENT_UNVERIFIED",
  });
});

test("canonical components are joined by exact name and version with deterministic exceptions", () => {
  const packages = [
    { name: "z-package", version: "2.0.0" },
    { name: "@scope/file-license", version: "1.0.0" },
    { name: "known", version: "3.0.0" },
  ];
  const licenses = new Map([
    ["known@3.0.0", "Apache-2.0"],
    ["@scope/file-license@1.0.0", "SEE LICENSE IN LICENSE.md"],
    ["z-package@1.0.0", "MIT"],
  ]);
  const evidence = buildSbomLicenseEvidence(packages, licenses);
  assert.equal(evidence.status, "INCOMPLETE_REVIEW_REQUIRED");
  assert.equal(evidence.componentCount, 3);
  assert.equal(evidence.declaredFromAlternateLock, 1);
  assert.equal(evidence.noAssertionCount, 2);
  assert.equal(evidence.missingAlternateLockMetadataCount, 1);
  assert.equal(evidence.licenseFileReferenceCount, 1);
  assert.deepEqual(evidence.exceptions.map(item => item.name), ["@scope/file-license", "z-package"]);
  assert.ok(evidence.exceptions.every(item => item.spdxLicenseDeclared === "NOASSERTION"));
});
