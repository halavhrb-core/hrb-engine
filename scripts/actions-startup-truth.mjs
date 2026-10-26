#!/usr/bin/env node
/**
 * Classify a GitHub Actions pre-job failure without upgrading an observation
 * into a claim about tests that never started.
 *
 * The input is an evidence envelope captured through the GitHub API. It binds:
 * - the last successful run and the first startup failure;
 * - the workflow-file inventories at both transition commits;
 * - the latest exact-head run and job count.
 *
 * A control-plane/event-registry boundary is reported only when the transition commits have
 * byte-identical workflow inventories and the first/latest failures are
 * GitHub's synthetic BuildFailed/startup_failure runs with zero jobs. The tool
 * deliberately does not guess whether the cause is policy, billing, quota, an
 * action allow-list or event-registry state.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const SHA40 = /^[a-f0-9]{40}$/;
const BLOB_SHA = /^[a-f0-9]{40}$/;

function requireObject(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label}_INVALID`);
  }
  return value;
}

function normalizeInventory(value, label) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`${label}_EMPTY`);
  }
  const names = new Set();
  return value
    .map((entry, index) => {
      const item = requireObject(entry, `${label}_${index}`);
      if (
        typeof item.name !== "string" ||
        !/^[A-Za-z0-9._-]+\.ya?ml$/.test(item.name) ||
        !BLOB_SHA.test(item.sha)
      ) {
        throw new Error(`${label}_${index}_INVALID`);
      }
      if (names.has(item.name)) throw new Error(`${label}_DUPLICATE_NAME`);
      names.add(item.name);
      return { name: item.name, sha: item.sha };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

function normalizeRun(value, label) {
  const run = requireObject(value, label);
  if (
    !Number.isSafeInteger(run.id) ||
    run.id <= 0 ||
    !SHA40.test(run.headSha) ||
    typeof run.createdAt !== "string" ||
    !Number.isFinite(Date.parse(run.createdAt)) ||
    !Number.isSafeInteger(run.jobsTotal) ||
    run.jobsTotal < 0
  ) {
    throw new Error(`${label}_INVALID`);
  }
  return {
    id: run.id,
    headSha: run.headSha,
    createdAt: new Date(run.createdAt).toISOString(),
    path: String(run.path ?? ""),
    conclusion: String(run.conclusion ?? ""),
    jobsTotal: run.jobsTotal,
    url: typeof run.url === "string" ? run.url : null,
  };
}

function sameInventory(left, right) {
  return (
    left.length === right.length &&
    left.every(
      (entry, index) =>
        entry.name === right[index].name && entry.sha === right[index].sha
    )
  );
}

function isPreJobBuildFailure(run) {
  return (
    run.path === "BuildFailed" &&
    run.conclusion === "startup_failure" &&
    run.jobsTotal === 0
  );
}

export function classifyActionsStartupEvidence(input) {
  const envelope = requireObject(input, "EVIDENCE");
  if (envelope.schema !== "HRB_ACTIONS_STARTUP_EVIDENCE_V1") {
    throw new Error("EVIDENCE_SCHEMA_UNSUPPORTED");
  }
  if (
    typeof envelope.observedAt !== "string" ||
    !Number.isFinite(Date.parse(envelope.observedAt))
  ) {
    throw new Error("EVIDENCE_OBSERVED_AT_INVALID");
  }

  const transition = requireObject(envelope.transition, "TRANSITION");
  const lastSuccessful = normalizeRun(
    transition.lastSuccessfulRun,
    "LAST_SUCCESSFUL_RUN"
  );
  const firstFailure = normalizeRun(
    transition.firstStartupFailureRun,
    "FIRST_STARTUP_FAILURE_RUN"
  );
  const latest = normalizeRun(envelope.latestExactHeadRun, "LATEST_EXACT_HEAD_RUN");
  const baselineInventory = normalizeInventory(
    transition.lastSuccessfulWorkflowInventory,
    "LAST_SUCCESSFUL_WORKFLOW_INVENTORY"
  );
  const firstFailureInventory = normalizeInventory(
    transition.firstFailureWorkflowInventory,
    "FIRST_FAILURE_WORKFLOW_INVENTORY"
  );

  if (lastSuccessful.conclusion !== "success") {
    throw new Error("LAST_SUCCESSFUL_RUN_NOT_SUCCESS");
  }
  if (Date.parse(lastSuccessful.createdAt) >= Date.parse(firstFailure.createdAt)) {
    throw new Error("TRANSITION_ORDER_INVALID");
  }
  if (latest.headSha !== envelope.exactHeadSha || !SHA40.test(envelope.exactHeadSha)) {
    throw new Error("LATEST_HEAD_MISMATCH");
  }

  const workflowDefinitionsChangedAtTransition = !sameInventory(
    baselineInventory,
    firstFailureInventory
  );
  const transitionPreJobFailure = isPreJobBuildFailure(firstFailure);
  const latestPreJobFailure = isPreJobBuildFailure(latest);

  let classification = "UNVERIFIED_STARTUP_FAILURE";
  let ownerAction =
    "Capture the exact run, zero-job readback and workflow inventories before changing source.";

  if (
    transitionPreJobFailure &&
    latestPreJobFailure &&
    !workflowDefinitionsChangedAtTransition
  ) {
    classification = "CONTROL_PLANE_OR_EVENT_REGISTRY_BLOCKER";
    ownerAction =
      "Inspect GitHub organization/repository Actions enablement, billing/quota, action allow-list and event registry; restore job creation, then rerun the exact head.";
  } else if (transitionPreJobFailure && workflowDefinitionsChangedAtTransition) {
    classification = "WORKFLOW_SOURCE_CHANGE_REQUIRES_REVIEW";
    ownerAction =
      "Review only the workflow definitions changed at the success-to-failure transition before rerunning.";
  }

  return {
    schema: "HRB_ACTIONS_STARTUP_TRUTH_V1",
    observedAt: new Date(envelope.observedAt).toISOString(),
    exactHeadSha: envelope.exactHeadSha,
    classification,
    testsExecuted: false,
    accepted: false,
    workflowDefinitionsChangedAtTransition,
    transitionWorkflowFileCount: baselineInventory.length,
    transition: { lastSuccessful, firstFailure },
    latestExactHeadRun: latest,
    ownerAction,
    prohibitedInference:
      "A startup_failure with zero jobs is neither a passing nor a failing application/PostgreSQL test.",
  };
}

function main(argv) {
  if (argv.length < 1 || argv.length > 2) {
    console.error(
      "Usage: node scripts/actions-startup-truth.mjs <evidence.json> [receipt.json]"
    );
    process.exitCode = 64;
    return;
  }
  const inputPath = resolve(argv[0]);
  const receipt = classifyActionsStartupEvidence(
    JSON.parse(readFileSync(inputPath, "utf8"))
  );
  const rendered = `${JSON.stringify(receipt, null, 2)}\n`;
  if (argv[1]) writeFileSync(resolve(argv[1]), rendered, { flag: "wx" });
  else process.stdout.write(rendered);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  main(process.argv.slice(2));
}
