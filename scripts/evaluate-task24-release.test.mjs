import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { evaluateTask24Release } from "./evaluate-task24-release.mjs";

const SHA = "a".repeat(40);
const receiptShas = Object.fromEntries([
  "exactHeadCi", "independentReview", "tenantIsolation", "rbac",
  "backupRestore", "migrationsRollback", "productionChangesPreserved",
  "knownP0", "deploymentState",
].map(name => [name, SHA]));
const allPass = {
  candidateSha: SHA, prHeadSha: SHA, canonicalHeadSha: SHA, liveSha: SHA,
  exactHeadCi: "PASS", independentApprovals: 1,
  tenantIsolation: "PASS", rbac: "PASS", backupRestore: "PASS",
  migrationsRollback: "PASS", productionChangesPreserved: "PASS",
  knownP0: 0, deploymentInProgress: false, liveReady: true,
  releaseIdentity: "PASS",
  receiptShas,
};

describe("task 24 release decision", () => {
  it("allows deployment only when every pre-deploy gate passes", () => {
    const r = evaluateTask24Release(allPass);
    assert.equal(r.preDeployAllowed, true);
    assert.equal(r.releaseAccepted, true);
  });
  for (const [name, patch, failure] of [
    ["exact-head CI", { exactHeadCi: "UNVERIFIED" }, "exactHeadCiPassed"],
    ["independent review", { independentApprovals: 0 }, "independentReviewApproved"],
    ["known P0", { knownP0: 1 }, "knownP0IsZero"],
    ["backup/restore", { backupRestore: "UNVERIFIED" }, "backupRestorePassed"],
    ["tenant isolation", { tenantIsolation: "BLOCKED" }, "tenantIsolationPassed"],
    ["candidate/head mismatch", { prHeadSha: "b".repeat(40) }, "exactCandidateHead"],
    ["candidate/canonical mismatch", { canonicalHeadSha: "b".repeat(40) }, "canonicalCandidateHead"],
    ["missing canonical head", { canonicalHeadSha: undefined }, "canonicalCandidateHead"],
    ["parallel deployment", { deploymentInProgress: true }, "noDeploymentInProgress"],
  ]) {
    it(`blocks on ${name}`, () => {
      const r = evaluateTask24Release({ ...allPass, ...patch });
      assert.equal(r.preDeployAllowed, false);
      assert.ok(r.preDeployFailures.includes(failure));
      assert.equal(r.decision, "DEPLOY_BLOCKED");
    });
  }
  it("separates pre-deploy approval from post-deploy live acceptance", () => {
    const r = evaluateTask24Release({ ...allPass, liveReady: false, liveSha: "c".repeat(40) });
    assert.equal(r.preDeployAllowed, true);
    assert.equal(r.releaseAccepted, false);
    assert.deepEqual(r.postDeployFailures, ["liveReady", "liveMatchesCandidate"]);
  });
  for (const releaseIdentity of ["DEGRADED", undefined]) {
    it(`rejects post-deploy acceptance when release identity is ${releaseIdentity ?? "missing"}`, () => {
      const r = evaluateTask24Release({ ...allPass, releaseIdentity });
      assert.equal(r.preDeployAllowed, true);
      assert.equal(r.releaseAccepted, false);
      assert.deepEqual(r.postDeployFailures, ["releaseIdentityPassed"]);
    });
  }
  it("rejects string-coerced review and P0 receipts", () => {
    const r = evaluateTask24Release({
      ...allPass,
      independentApprovals: "1",
      knownP0: "0",
    });
    assert.equal(r.preDeployAllowed, false);
    assert.equal(r.releaseAccepted, false);
    assert.equal(r.gates.independentReviewApproved, false);
    assert.equal(r.gates.knownP0IsZero, false);
    assert.ok(r.preDeployFailures.includes("independentReviewApproved"));
    assert.ok(r.preDeployFailures.includes("knownP0IsZero"));
  });
  it("rejects otherwise passing values when candidate-bound receipts are absent", () => {
    const { receiptShas: _receiptShas, ...unbound } = allPass;
    const r = evaluateTask24Release(unbound);
    assert.equal(r.preDeployAllowed, false);
    assert.equal(r.gates.receiptsBoundToCandidate, false);
    assert.deepEqual(r.receiptShaFailures, Object.keys(receiptShas));
  });
  it("rejects a complete stale receipt set from a different candidate", () => {
    const staleReceiptShas = Object.fromEntries(
      Object.keys(receiptShas).map(name => [name, "b".repeat(40)]),
    );
    const r = evaluateTask24Release({ ...allPass, receiptShas: staleReceiptShas });
    assert.equal(r.preDeployAllowed, false);
    assert.equal(r.releaseAccepted, false);
    assert.ok(r.preDeployFailures.includes("receiptsBoundToCandidate"));
    assert.deepEqual(r.receiptShaFailures, Object.keys(receiptShas));
  });
  it("reports the exact receipt whose SHA does not match", () => {
    const r = evaluateTask24Release({
      ...allPass,
      receiptShas: { ...receiptShas, backupRestore: "c".repeat(40) },
    });
    assert.equal(r.preDeployAllowed, false);
    assert.deepEqual(r.receiptShaFailures, ["backupRestore"]);
  });
});

