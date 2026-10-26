import assert from "node:assert/strict";
import test from "node:test";

import { classifyActionsStartupEvidence } from "./actions-startup-truth.mjs";

const workflowInventory = [
  { name: "hrb-canonical-ci.yml", sha: "1".repeat(40) },
  { name: "security-ci.yml", sha: "2".repeat(40) },
];

function evidence() {
  return {
    schema: "HRB_ACTIONS_STARTUP_EVIDENCE_V1",
    observedAt: "2026-10-26T06:20:00.000Z",
    exactHeadSha: "c".repeat(40),
    transition: {
      lastSuccessfulRun: {
        id: 100,
        headSha: "a".repeat(40),
        createdAt: "2026-10-14T16:06:46.000Z",
        path: ".github/workflows/hrb-canonical-ci.yml",
        conclusion: "success",
        jobsTotal: 7,
        url: "https://github.com/example/repo/actions/runs/100",
      },
      firstStartupFailureRun: {
        id: 101,
        headSha: "b".repeat(40),
        createdAt: "2026-10-15T07:05:33.000Z",
        path: "BuildFailed",
        conclusion: "startup_failure",
        jobsTotal: 0,
        url: "https://github.com/example/repo/actions/runs/101",
      },
      lastSuccessfulWorkflowInventory: workflowInventory.map(entry => ({ ...entry })),
      firstFailureWorkflowInventory: workflowInventory
        .map(entry => ({ ...entry }))
        .reverse(),
    },
    latestExactHeadRun: {
      id: 200,
      headSha: "c".repeat(40),
      createdAt: "2026-10-26T05:01:13.000Z",
      path: "BuildFailed",
      conclusion: "startup_failure",
      jobsTotal: 0,
      url: "https://github.com/example/repo/actions/runs/200",
    },
  };
}

test("classifies unchanged transition plus zero-job BuildFailed as control-plane blocker", () => {
  const result = classifyActionsStartupEvidence(evidence());
  assert.equal(result.classification, "CONTROL_PLANE_OR_EVENT_REGISTRY_BLOCKER");
  assert.equal(result.workflowDefinitionsChangedAtTransition, false);
  assert.equal(result.testsExecuted, false);
  assert.equal(result.accepted, false);
});

test("does not blame the control plane when workflow source changed at transition", () => {
  const input = evidence();
  input.transition.firstFailureWorkflowInventory[0] = {
    ...input.transition.firstFailureWorkflowInventory[0],
    sha: "3".repeat(40),
  };
  const result = classifyActionsStartupEvidence(input);
  assert.equal(result.classification, "WORKFLOW_SOURCE_CHANGE_REQUIRES_REVIEW");
  assert.equal(result.workflowDefinitionsChangedAtTransition, true);
});

test("keeps a non-BuildFailed latest run unverified", () => {
  const input = evidence();
  input.latestExactHeadRun.path = ".github/workflows/hrb-canonical-ci.yml";
  const result = classifyActionsStartupEvidence(input);
  assert.equal(result.classification, "UNVERIFIED_STARTUP_FAILURE");
});

test("rejects a latest run bound to a different head", () => {
  const input = evidence();
  input.latestExactHeadRun.headSha = "d".repeat(40);
  assert.throws(
    () => classifyActionsStartupEvidence(input),
    /LATEST_HEAD_MISMATCH/
  );
});

test("rejects duplicate workflow names", () => {
  const input = evidence();
  input.transition.lastSuccessfulWorkflowInventory.push({
    ...workflowInventory[0],
  });
  assert.throws(
    () => classifyActionsStartupEvidence(input),
    /LAST_SUCCESSFUL_WORKFLOW_INVENTORY_DUPLICATE_NAME/
  );
});

test("rejects reversed success-to-failure chronology", () => {
  const input = evidence();
  input.transition.firstStartupFailureRun.createdAt =
    "2026-10-14T15:00:00.000Z";
  assert.throws(
    () => classifyActionsStartupEvidence(input),
    /TRANSITION_ORDER_INVALID/
  );
});
