#!/usr/bin/env node

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CONSUMER_STATUS = new Set(["PROVEN_IN_REPOSITORY", "UNPROVEN"]);
const TEST_STATUS = new Set(["DIRECT_TEST_IMPORT_FOUND", "NO_DIRECT_TEST_IMPORT_FOUND"]);
const LICENSE_STATUS = new Set(["ASSERTED_FROM_LOCK_EVIDENCE", "INCOMPLETE_NOASSERTION"]);
const INSTALLED_STATUS = new Set(["NOT_MEASURED_REPOSITORY_ONLY"]);
const DISPOSITIONS = new Set(["KEEP_EXISTING_NO_REPLACEMENT_GAP_PROVEN", "REVIEW_BEFORE_RETENTION_OR_REMOVAL"]);

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function numeric(value) {
  return Number.isInteger(value) && value >= 0;
}

function requiredText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

export function verifyComponentConsumerIndex(index, expectedSourceSha) {
  const failures = [];
  const warnings = [];
  if (!index || typeof index !== "object") return { status: "FAIL", failures: ["INDEX_NOT_OBJECT"], warnings, counts: null };
  if (index.schemaVersion !== 1) failures.push("UNSUPPORTED_SCHEMA_VERSION");
  if (!requiredText(expectedSourceSha) || index.sourceSha !== expectedSourceSha) failures.push("SOURCE_SHA_MISMATCH");
  if (!requiredText(index.generatedAt) || Number.isNaN(Date.parse(index.generatedAt))) failures.push("INVALID_GENERATED_AT");
  if (!requiredText(index.evidenceBoundary)) failures.push("MISSING_EVIDENCE_BOUNDARY");
  if (!Array.isArray(index.components)) failures.push("COMPONENTS_NOT_ARRAY");
  if (!index.coverage || typeof index.coverage !== "object") failures.push("COVERAGE_NOT_OBJECT");
  if (failures.length) return { status: "FAIL", failures, warnings, counts: null };

  const names = [];
  for (const [position, component] of index.components.entries()) {
    const prefix = `COMPONENT_${position}`;
    if (!requiredText(component?.name)) failures.push(`${prefix}_MISSING_NAME`);
    else names.push(component.name);
    if (!["RUNTIME", "DEVELOPMENT"].includes(component?.dependencyKind)) failures.push(`${prefix}_INVALID_DEPENDENCY_KIND`);
    for (const key of ["declaredSpecifier", "location", "purpose", "customerImpact"]) {
      if (!requiredText(component?.[key])) failures.push(`${prefix}_MISSING_${key.toUpperCase()}`);
    }
    for (const key of ["resolvedVersions", "licenseClaims", "consumerEvidence", "testEvidence"]) {
      if (!Array.isArray(component?.[key])) failures.push(`${prefix}_${key.toUpperCase()}_NOT_ARRAY`);
    }
    if (!CONSUMER_STATUS.has(component?.consumerStatus)) failures.push(`${prefix}_INVALID_CONSUMER_STATUS`);
    if (!TEST_STATUS.has(component?.testStatus)) failures.push(`${prefix}_INVALID_TEST_STATUS`);
    if (!LICENSE_STATUS.has(component?.licenseStatus)) failures.push(`${prefix}_INVALID_LICENSE_STATUS`);
    if (!INSTALLED_STATUS.has(component?.installedStatus)) failures.push(`${prefix}_INVALID_INSTALLED_STATUS`);
    if (!DISPOSITIONS.has(component?.alternativeDisposition)) failures.push(`${prefix}_INVALID_DISPOSITION`);
    if (component?.consumerStatus === "PROVEN_IN_REPOSITORY" && !component.consumerEvidence?.length) failures.push(`${prefix}_PROVEN_WITHOUT_CONSUMER`);
    if (component?.consumerStatus === "UNPROVEN" && component.consumerEvidence?.length) failures.push(`${prefix}_UNPROVEN_WITH_CONSUMER`);
    if (component?.testStatus === "DIRECT_TEST_IMPORT_FOUND" && !component.testEvidence?.length) failures.push(`${prefix}_TESTED_WITHOUT_EVIDENCE`);
    if (component?.licenseStatus === "ASSERTED_FROM_LOCK_EVIDENCE" && component.licenseClaims?.includes("NOASSERTION")) failures.push(`${prefix}_ASSERTED_WITH_NOASSERTION`);
  }

  if (new Set(names).size !== names.length) failures.push("DUPLICATE_DIRECT_COMPONENT");
  if (JSON.stringify(names) !== JSON.stringify([...names].sort((a, b) => a.localeCompare(b)))) failures.push("COMPONENTS_NOT_SORTED");

  const c = index.coverage;
  for (const [key, value] of Object.entries(c)) if (!numeric(value)) failures.push(`INVALID_COVERAGE_${key.toUpperCase()}`);
  const derived = {
    directComponents: index.components.length,
    directRuntimeComponents: index.components.filter(x => x.dependencyKind === "RUNTIME").length,
    directDevelopmentComponents: index.components.filter(x => x.dependencyKind === "DEVELOPMENT").length,
    withProvenConsumer: index.components.filter(x => x.consumerStatus === "PROVEN_IN_REPOSITORY").length,
    withoutProvenConsumer: index.components.filter(x => x.consumerStatus === "UNPROVEN").length,
    withDirectTestEvidence: index.components.filter(x => x.testEvidence?.length).length,
    withoutDirectTestEvidence: index.components.filter(x => !x.testEvidence?.length).length,
    withAssertedLicense: index.components.filter(x => x.licenseStatus === "ASSERTED_FROM_LOCK_EVIDENCE").length,
    withoutAssertedLicense: index.components.filter(x => x.licenseStatus === "INCOMPLETE_NOASSERTION").length,
  };
  for (const [key, value] of Object.entries(derived)) if (c[key] !== value) failures.push(`COVERAGE_MISMATCH_${key.toUpperCase()}`);
  if (!numeric(c.transitiveSbomOnly)) failures.push("INVALID_COVERAGE_TRANSITIVESBOMONLY");

  if (c.withoutProvenConsumer > 0) warnings.push({ code: "UNPROVEN_DIRECT_CONSUMERS", count: c.withoutProvenConsumer });
  if (c.withoutDirectTestEvidence > 0) warnings.push({ code: "DIRECT_COMPONENTS_WITHOUT_DIRECT_TEST_IMPORT", count: c.withoutDirectTestEvidence });
  if (c.withoutAssertedLicense > 0) warnings.push({ code: "DIRECT_COMPONENTS_WITH_NOASSERTION", count: c.withoutAssertedLicense });
  return { status: failures.length ? "FAIL" : "PASS", failures, warnings, counts: c };
}

export function buildVerificationReceipt(rawArtifact, expectedSourceSha, verifiedAt) {
  const index = JSON.parse(rawArtifact);
  const verification = verifyComponentConsumerIndex(index, expectedSourceSha);
  return {
    schemaVersion: 1,
    verifiedAt,
    expectedSourceSha,
    artifactSha256: sha256(rawArtifact),
    ...verification,
    evidenceBoundary: "PASS validates artifact structure, source binding, arithmetic and internal evidence consistency only. It is not proof of installation, runtime execution, security, performance, production use or customer acceptance.",
  };
}

function atomicWrite(filePath, value) {
  mkdirSync(path.dirname(filePath), { recursive: true });
  const temporary = `${filePath}.tmp-${process.pid}`;
  writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  renameSync(temporary, filePath);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const [artifactPath = "artifacts/component-consumer-index.json", expectedSourceSha = process.env.GITHUB_SHA, receiptPath = "artifacts/component-consumer-index-verification.json"] = process.argv.slice(2);
  if (!requiredText(expectedSourceSha)) throw new Error("Expected source SHA is required");
  const raw = readFileSync(path.resolve(artifactPath), "utf8");
  const verifiedAt = process.env.SOURCE_DATE_EPOCH ? new Date(Number(process.env.SOURCE_DATE_EPOCH) * 1000).toISOString() : new Date().toISOString();
  let receipt;
  try {
    receipt = buildVerificationReceipt(raw, expectedSourceSha, verifiedAt);
  } catch (error) {
    receipt = {
      schemaVersion: 1, verifiedAt, expectedSourceSha, artifactSha256: sha256(raw), status: "FAIL",
      failures: ["ARTIFACT_PARSE_FAILED"], warnings: [], counts: null,
      evidenceBoundary: "The artifact could not be parsed; no component evidence is accepted.",
    };
  }
  atomicWrite(path.resolve(receiptPath), receipt);
  process.stdout.write(`${JSON.stringify({ receipt: receiptPath, status: receipt.status, failures: receipt.failures.length, warnings: receipt.warnings.length, artifactSha256: receipt.artifactSha256 })}\n`);
  if (receipt.status !== "PASS") process.exitCode = 1;
}
