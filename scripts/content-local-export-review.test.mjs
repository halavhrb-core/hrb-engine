import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildServerLocalExportReviewPayload,
  classifyServerLocalExportReviewReplay,
  toServerLocalExportReviewReceipt,
} from "../shared/content-local-export-review.ts";

const HASH = "a".repeat(64);
const input = {
  actorId: "705",
  packageRequestSha256: HASH,
  videoSha256: "b".repeat(64),
  localReviewReceiptSha256: "c".repeat(64),
  decision: "APPROVE_LOCAL_EXPORT",
  reasonCode: "CONTENT_RIGHTS_VERIFIED",
};

test("builds an authenticated server record that remains explicitly unpublished", () => {
  const payload = buildServerLocalExportReviewPayload(input);
  const receipt = toServerLocalExportReviewReceipt(payload, 17, "2026-10-26T10:00:00.000Z", false);
  assert.equal(receipt.authenticated, true);
  assert.equal(receipt.connectionState, "SERVER_RECORDED_LOCAL_REVIEW");
  assert.equal(receipt.reviewState, "APPROVED_LOCAL_EXPORT");
  assert.equal(receipt.exportState, "READY_FOR_MANUAL_LOCAL_EXPORT");
  assert.equal(receipt.publishState, "NOT_PUBLISHED");
  assert.match(receipt.actorBindingSha256, /^[a-f0-9]{64}$/);
  assert.ok(!Object.hasOwn(receipt, "actorId"));
});

test("maps requested changes and rejection to blocked next actions", () => {
  const changes = buildServerLocalExportReviewPayload({ ...input, decision: "REQUEST_CHANGES", reasonCode: "COPY_CHANGE_REQUIRED" });
  const rejected = buildServerLocalExportReviewPayload({ ...input, decision: "REJECT", reasonCode: "POLICY_RESTRICTED" });
  assert.equal(toServerLocalExportReviewReceipt(changes, 1, "2026-10-26T10:00:00Z", false).nextAction, "REVISE_PACKAGE");
  assert.equal(toServerLocalExportReviewReceipt(rejected, 2, "2026-10-26T10:00:00Z", false).exportState, "BLOCKED_REJECTED");
});

test("rejects mismatched decision and reason", () => {
  assert.throws(
    () => buildServerLocalExportReviewPayload({ ...input, decision: "APPROVE_LOCAL_EXPORT", reasonCode: "COPY_CHANGE_REQUIRED" }),
    /CONTENT_PRODUCT_REVIEW_REASON_INVALID/,
  );
});

test("rejects malformed actor and artifact hashes", () => {
  assert.throws(() => buildServerLocalExportReviewPayload({ ...input, actorId: "owner-from-client" }), /ACTOR_INVALID/);
  assert.throws(() => buildServerLocalExportReviewPayload({ ...input, videoSha256: "" }), /HASH_INVALID/);
});

test("replays only an identical authenticated decision", () => {
  const payload = buildServerLocalExportReviewPayload(input);
  assert.deepEqual(classifyServerLocalExportReviewReplay(payload, payload), payload);
  const changed = buildServerLocalExportReviewPayload({ ...input, videoSha256: "d".repeat(64) });
  assert.throws(() => classifyServerLocalExportReviewReplay(payload, changed), /REVIEW_CONFLICT/);
});

test("rejects corrupt stored events rather than promoting them", () => {
  const payload = buildServerLocalExportReviewPayload(input);
  assert.throws(() => classifyServerLocalExportReviewReplay({ ...payload, schema: "UNKNOWN" }, payload), /EVENT_CORRUPT/);
});

test("router derives actor identity from the authenticated platform-owner context", () => {
  const router = readFileSync(new URL("../server/routers/contentLocalExportReview.ts", import.meta.url), "utf8");
  assert.match(router, /platformOwnerProcedure/);
  assert.match(router, /actorId:\s*String\(ctx\.user\.id\)/);
  assert.doesNotMatch(router, /actorId:\s*z\./);
  assert.doesNotMatch(router, /publicProcedure|protectedProcedure|tenantProcedure/);
});

test("store serializes on the tenant job and never opens publishing", () => {
  const store = readFileSync(new URL("../server/services/contentLocalExportReviewStore.ts", import.meta.url), "utf8");
  assert.match(store, /WHERE tenant_id = \$\{input\.tenantId\} AND job_id = \$\{input\.jobId\}[\s\S]*FOR UPDATE/);
  assert.match(store, /LOCAL_EXPORT_REVIEW_DECIDED/);
  assert.doesNotMatch(store, /UPDATE\s+content_jobs/i);
  assert.doesNotMatch(store, /OWNER_APPROVED|PUBLISH_DRAFT/);
});
