#!/usr/bin/env node
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const SHA = /^[0-9a-f]{40}$/i;
const REQUIRED_PREDEPLOY_RECEIPTS = [
  "exactHeadCi",
  "independentReview",
  "tenantIsolation",
  "rbac",
  "backupRestore",
  "migrationsRollback",
  "productionChangesPreserved",
  "knownP0",
  "deploymentState",
];

export function evaluateTask24Release(input) {
  const candidateSha = typeof input?.candidateSha === "string" ? input.candidateSha.toLowerCase() : null;
  const prHeadSha = typeof input?.prHeadSha === "string" ? input.prHeadSha.toLowerCase() : null;
  const canonicalHeadSha = typeof input?.canonicalHeadSha === "string"
    ? input.canonicalHeadSha.toLowerCase()
    : null;
  const liveSha = typeof input?.liveSha === "string" ? input.liveSha.toLowerCase() : null;
  const receiptShas = input?.receiptShas;
  const receiptShaFailures = REQUIRED_PREDEPLOY_RECEIPTS.filter(name => {
    const receiptSha = typeof receiptShas?.[name] === "string"
      ? receiptShas[name].toLowerCase()
      : null;
    return !candidateSha || !receiptSha || !SHA.test(receiptSha) || receiptSha !== candidateSha;
  });
  const gates = {
    candidateShaValid: Boolean(candidateSha && SHA.test(candidateSha)),
    exactCandidateHead: Boolean(candidateSha && prHeadSha && candidateSha === prHeadSha),
    canonicalCandidateHead:
      Boolean(candidateSha && canonicalHeadSha && candidateSha === canonicalHeadSha),
    exactHeadCiPassed: input?.exactHeadCi === "PASS",
    independentReviewApproved:
      Number.isInteger(input?.independentApprovals) && input.independentApprovals >= 1,
    tenantIsolationPassed: input?.tenantIsolation === "PASS",
    rbacPassed: input?.rbac === "PASS",
    backupRestorePassed: input?.backupRestore === "PASS",
    migrationsRollbackPassed: input?.migrationsRollback === "PASS",
    productionChangesPreserved: input?.productionChangesPreserved === "PASS",
    knownP0IsZero: Number.isInteger(input?.knownP0) && input.knownP0 === 0,
    noDeploymentInProgress: input?.deploymentInProgress === false,
    receiptsBoundToCandidate: receiptShaFailures.length === 0,
    liveReady: input?.liveReady === true,
    liveMatchesCandidate: Boolean(candidateSha && liveSha && candidateSha === liveSha),
    releaseIdentityPassed: input?.releaseIdentity === "PASS",
  };
  const preDeployGateNames = Object.keys(gates).filter(name =>
    !["liveReady", "liveMatchesCandidate", "releaseIdentityPassed"].includes(name));
  const preDeployFailures = preDeployGateNames.filter(name => !gates[name]);
  const postDeployFailures = [
    "liveReady",
    "liveMatchesCandidate",
    "releaseIdentityPassed",
  ].filter(name => !gates[name]);
  return {
    schemaVersion: 1,
    candidateSha,
    prHeadSha,
    canonicalHeadSha,
    liveSha,
    gates,
    preDeployAllowed: preDeployFailures.length === 0,
    releaseAccepted: preDeployFailures.length === 0 && postDeployFailures.length === 0,
    preDeployFailures,
    postDeployFailures,
    receiptShaFailures,
    decision: preDeployFailures.length === 0 ? "DEPLOY_ALLOWED_PENDING_POST_DEPLOY_ACCEPTANCE" : "DEPLOY_BLOCKED",
    note: "Task 24 is fail closed: a PR candidate is not releasable until it is the canonical head, and a passing code test never substitutes for exact-head CI, independent review, database recovery, tenant/RBAC, P0=0, live SHA or release-identity acceptance.",
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const inputPath = process.argv[2];
  if (!inputPath) {
    console.error("USAGE: evaluate-task24-release.mjs <input.json>");
    process.exitCode = 2;
  } else {
    const report = evaluateTask24Release(JSON.parse(fs.readFileSync(inputPath, "utf8")));
    console.log(JSON.stringify(report, null, 2));
    if (!report.preDeployAllowed) process.exitCode = 1;
  }
}

