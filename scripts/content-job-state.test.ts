import assert from "node:assert/strict";
import test from "node:test";
import {
  assertContentJobIdentity,
  assertContentJobLease,
  assertContentJobLeaseSeconds,
  assertContentStageCanStart,
  assertContentStageCostMicros,
  canClaimContentJob,
  classifyContentJobReplay,
  contentJobStatusAfterStage,
  readyContentStages,
} from "../shared/content-job-state.ts";

const hashA = "a".repeat(64);
const hashB = "b".repeat(64);
const identity = { tenantId: "tenant-a", idempotencyKey: "product-video:sku-1:v1", requestSha256: hashA };

test("same tenant/key/hash is a replay", () => {
  assert.equal(classifyContentJobReplay(identity, { ...identity }), "REPLAY");
});

test("same key with changed payload fails closed", () => {
  assert.throws(
    () => classifyContentJobReplay(identity, { ...identity, requestSha256: hashB }),
    /CONTENT_JOB_IDEMPOTENCY_CONFLICT/,
  );
});

test("same key in another tenant is independent", () => {
  assert.equal(classifyContentJobReplay(identity, { ...identity, tenantId: "tenant-b" }), "NEW");
});

test("identity rejects malformed hashes and keys", () => {
  assert.throws(() => assertContentJobIdentity({ ...identity, requestSha256: "abc" }), /REQUEST_HASH_INVALID/);
  assert.throws(() => assertContentJobIdentity({ ...identity, idempotencyKey: " key with spaces " }), /IDEMPOTENCY_KEY_INVALID/);
});

test("pending and retry jobs can be claimed", () => {
  const now = new Date("2026-10-24T16:00:00Z");
  assert.equal(canClaimContentJob("PENDING", null, now), true);
  assert.equal(canClaimContentJob("WAITING_RETRY", null, now), true);
});

test("an active lease cannot be stolen", () => {
  const now = new Date("2026-10-24T16:00:00Z");
  assert.equal(canClaimContentJob("RUNNING", new Date("2026-10-24T16:01:00Z"), now), false);
});

test("an expired running lease is resumable", () => {
  const now = new Date("2026-10-24T16:00:00Z");
  assert.equal(canClaimContentJob("RUNNING", new Date("2026-10-24T15:59:59Z"), now), true);
});

test("review waits for a durable owner approval before it can resume", () => {
  const now = new Date("2026-10-24T16:00:00Z");
  assert.equal(canClaimContentJob("REVIEW_REQUIRED", null, now), false);
  assert.equal(canClaimContentJob("REVIEW_REQUIRED", null, now, true), true);
});

test("heartbeat requires the exact unexpired lease token", () => {
  const now = new Date("2026-10-24T16:00:00Z");
  assert.doesNotThrow(() => assertContentJobLease("token-a", "token-a", new Date("2026-10-24T16:01:00Z"), now));
  assert.throws(() => assertContentJobLease("token-a", "token-b", new Date("2026-10-24T16:01:00Z"), now), /TOKEN_INVALID/);
  assert.throws(() => assertContentJobLease("token-a", "token-a", now, now), /LEASE_EXPIRED/);
});

test("lease duration is bounded", () => {
  assert.doesNotThrow(() => assertContentJobLeaseSeconds(120));
  assert.throws(() => assertContentJobLeaseSeconds(29), /LEASE_DURATION_INVALID/);
  assert.throws(() => assertContentJobLeaseSeconds(601), /LEASE_DURATION_INVALID/);
});

test("brief is the only first stage", () => {
  assert.deepEqual(readyContentStages(new Set()), ["BRIEF"]);
});

test("visual and voice legs become ready together", () => {
  const succeeded = new Set(["BRIEF", "ARTICLE", "CAMPAIGN_COPY", "SCRIPT_STORYBOARD"] as const);
  assert.deepEqual(readyContentStages(succeeded), ["VISUAL_ASSETS", "VOICE_CAPTIONS"]);
});

test("video compose waits for both parallel legs", () => {
  const partial = new Set(["BRIEF", "ARTICLE", "CAMPAIGN_COPY", "SCRIPT_STORYBOARD", "VISUAL_ASSETS"] as const);
  assert.equal(readyContentStages(partial).includes("VIDEO_COMPOSE"), false);
  partial.add("VOICE_CAPTIONS");
  assert.equal(readyContentStages(partial).includes("VIDEO_COMPOSE"), true);
});

test("active stage cannot be started twice", () => {
  assert.throws(
    () => assertContentStageCanStart("BRIEF", new Set(), new Set(["BRIEF"]), false),
    /DEPENDENCY_NOT_READY/,
  );
});

test("publish draft requires completed review and explicit owner approval", () => {
  const succeeded = new Set([
    "BRIEF", "ARTICLE", "CAMPAIGN_COPY", "SCRIPT_STORYBOARD", "VISUAL_ASSETS",
    "VOICE_CAPTIONS", "VIDEO_COMPOSE", "REVIEW",
  ] as const);
  assert.throws(() => assertContentStageCanStart("PUBLISH_DRAFT", succeeded, new Set(), false), /OWNER_APPROVAL_REQUIRED/);
  assert.doesNotThrow(() => assertContentStageCanStart("PUBLISH_DRAFT", succeeded, new Set(), true));
});

test("stage outcomes drive resumable and review-safe job states", () => {
  assert.equal(contentJobStatusAfterStage("VIDEO_COMPOSE", "RETRYABLE"), "WAITING_RETRY");
  assert.equal(contentJobStatusAfterStage("VIDEO_COMPOSE", "FAILED"), "FAILED");
  assert.equal(contentJobStatusAfterStage("REVIEW", "SUCCEEDED"), "REVIEW_REQUIRED");
  assert.equal(contentJobStatusAfterStage("PUBLISH_DRAFT", "SUCCEEDED"), "COMPLETED");
});

test("negative or unsafe cost values are rejected", () => {
  assert.doesNotThrow(() => assertContentStageCostMicros(0));
  assert.throws(() => assertContentStageCostMicros(-1), /COST_INVALID/);
  assert.throws(() => assertContentStageCostMicros(Number.MAX_SAFE_INTEGER + 1), /COST_INVALID/);
});
