import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolveJourneyEvent, summarizeJourneyVisit } from "../server/onboarding/journeyTelemetryPolicy.ts";

const visitId = "5f8c0b40-87b0-4f45-8c27-b8ce84a4c214", actorId = 17, pageCode = "SCAN_DRAFT";
const event = (sequence, eventType, reasonCode = null, createdAt = `2026-10-25T15:0${sequence}:00.000Z`) =>
  ({ visitId, actorId, pageCode, sequence, eventType, reasonCode, createdAt });
const candidate = (sequence, eventType, reasonCode = null) => ({ visitId, actorId, pageCode, sequence, eventType, reasonCode });

test("requires an explicit first STARTED event", () => {
  assert.throws(() => resolveJourneyEvent([], candidate(1, "STOPPED")), /VISIT_MUST_START_EXPLICITLY/);
  assert.deepEqual(resolveJourneyEvent([], candidate(1, "STARTED")), { kind: "INSERT" });
});
test("replays an exact event without a duplicate write", () => {
  assert.equal(resolveJourneyEvent([event(1, "STARTED")], candidate(1, "STARTED")).kind, "REPLAY");
});
test("rejects a changed payload at the same sequence", () => {
  assert.throws(() => resolveJourneyEvent([event(1, "STARTED")], candidate(1, "BLOCKED", "REQUIRED_INPUT")), /EVENT_SEQUENCE_CONFLICT/);
});
test("rejects sequence gaps", () => {
  assert.throws(() => resolveJourneyEvent([event(1, "STARTED")], candidate(3, "STOPPED")), /EVENT_SEQUENCE_GAP/);
});
test("requires a fixed reason for BLOCKED and permits stop provenance", () => {
  assert.throws(() => resolveJourneyEvent([event(1, "STARTED")], candidate(2, "BLOCKED")), /BLOCK_REASON_REQUIRED/);
  assert.deepEqual(resolveJourneyEvent([event(1, "STARTED")], candidate(2, "STOPPED", "PAGE_HIDDEN")), { kind: "INSERT" });
  assert.throws(() => resolveJourneyEvent([event(1, "STARTED")], candidate(2, "RESUMED", "PAGE_HIDDEN")), /REASON_ONLY_ALLOWED/);
});
test("allows blocked, resumed and completed transitions", () => {
  const stored = [event(1, "STARTED"), event(2, "BLOCKED", "REQUIRED_INPUT"), event(3, "RESUMED")];
  assert.deepEqual(resolveJourneyEvent(stored, candidate(4, "COMPLETED")), { kind: "INSERT" });
});
test("rejects any event after a terminal event", () => {
  assert.throws(() => resolveJourneyEvent([event(1, "STARTED"), event(2, "STOPPED")], candidate(3, "RESUMED")), /INVALID_EVENT_TRANSITION/);
});
test("rejects visit reuse across actor or page scope", () => {
  assert.throws(() => resolveJourneyEvent([event(1, "STARTED")], { ...candidate(2, "STOPPED"), actorId: 18 }), /VISIT_SCOPE_CONFLICT/);
});
test("keeps duration null for a live visit instead of coercing it to zero", () => {
  assert.equal(summarizeJourneyVisit([event(1, "STARTED")]).durationMs, null);
});
test("measures terminal and blocked duration from server timestamps", () => {
  const summary = summarizeJourneyVisit([
    event(1, "STARTED", null, "2026-10-25T15:00:00.000Z"),
    event(2, "BLOCKED", "OWNER_REVIEW_PENDING", "2026-10-25T15:01:00.000Z"),
    event(3, "RESUMED", null, "2026-10-25T15:03:00.000Z"),
    event(4, "COMPLETED", null, "2026-10-25T15:05:00.000Z"),
  ]);
  assert.equal(summary.durationMs, 300000);
  assert.equal(summary.blockedDurationMs, 120000);
  assert.deepEqual(summary.reasonCodes, ["OWNER_REVIEW_PENDING"]);
});
test("keeps blocked duration null while the delay is still open", () => {
  const summary = summarizeJourneyVisit([event(1, "STARTED"), event(2, "BLOCKED", "REQUIRED_INPUT")]);
  assert.equal(summary.durationMs, null); assert.equal(summary.blockedDurationMs, null);
});
test("the HTTP store serializes each tenant visit and scopes every read", () => {
  const source = readFileSync(new URL("../server/onboarding/journeyTelemetryHttp.ts", import.meta.url), "utf8");
  assert.match(source, /pg_advisory_xact_lock/);
  assert.match(source, /tenant_id = \$\{owner\.tenantId\}/);
  assert.match(source, /actor_id = \$\{owner\.actorId\}/);
  assert.match(source, /ONBOARDING_PAGE_VISIT/);
});
test("the HTTP response declares privacy boundaries", () => {
  const source = readFileSync(new URL("../server/onboarding/journeyTelemetryHttp.ts", import.meta.url), "utf8");
  assert.match(source, /rawUrlsStored: false/);
  assert.match(source, /freeTextReasonsStored: false/);
  assert.doesNotMatch(source, /ip_address|user_agent/);
});
test("the browser tracker sends fixed page codes rather than URLs", () => {
  const source = readFileSync(new URL("../client/src/onboarding/journeyTracker.ts", import.meta.url), "utf8");
  for (const page of ["CAMERA_SCAN", "SCAN_DRAFT", "BUSINESS_IDENTITY", "OWNER_REVIEW", "SESSION_SECURITY", "STATUS_REVIEW"]) {
    assert.match(source, new RegExp(`\\"${page}\\"`));
  }
  assert.doesNotMatch(source, /location\.(href|pathname)|document\.URL|navigator\.userAgent/);
});
test("the isolated HTTP allow-list exposes only read and write journey receipts", () => {
  const source = readFileSync(new URL("../server/onboarding/app.ts", import.meta.url), "utf8");
  assert.match(source, /GET \/api\/onboarding\/journey-events/);
  assert.match(source, /POST \/api\/onboarding\/journey-events/);
  assert.match(source, /registerOnboardingJourneyTelemetry\(app\)/);
});
