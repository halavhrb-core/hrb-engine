import assert from "node:assert/strict";
import test from "node:test";
import {
  JOURNEY_OUTBOX_LIMIT,
  restoreJourneyOutbox,
  serializeJourneyOutbox,
} from "../client/src/onboarding/journeyOutbox.ts";

const visitId = "5f8c0b40-87b0-4f45-8c27-b8ce84a4c214";
const event = (sequence, eventType = "STOPPED", reasonCode = "PAGE_HIDDEN") => ({
  visitId, pageCode: "SCAN_DRAFT", sequence, eventType, reasonCode,
});

test("round-trips only the bounded fixed-code continuation contract", () => {
  const events = [event(2, "BLOCKED", "CAMERA_PERMISSION"), event(3, "RESUMED", null), event(4)];
  assert.deepEqual(restoreJourneyOutbox(serializeJourneyOutbox(events)), events);
});

test("never persists STARTED or sequence one", () => {
  assert.throws(() => serializeJourneyOutbox([event(1, "STARTED", null)]), /INVALID_JOURNEY_OUTBOX/);
  assert.deepEqual(restoreJourneyOutbox(JSON.stringify({ version: 1, events: [event(1)] })), []);
});

test("fails closed on unknown fields, codes and free-text reasons", () => {
  assert.deepEqual(restoreJourneyOutbox(JSON.stringify({ version: 1, events: [{ ...event(2), rawUrl: "/private" }] })), []);
  assert.deepEqual(restoreJourneyOutbox(JSON.stringify({ version: 1, events: [{ ...event(2), pageCode: "ADMIN" }] })), []);
  assert.deepEqual(restoreJourneyOutbox(JSON.stringify({ version: 1, events: [event(2, "BLOCKED", "typed by owner")] })), []);
});

test("rejects oversized queues instead of silently dropping the ordered head", () => {
  const events = Array.from({ length: JOURNEY_OUTBOX_LIMIT + 1 }, (_, index) => event(index + 2));
  assert.throws(() => serializeJourneyOutbox(events), /INVALID_JOURNEY_OUTBOX/);
});

test("requires strictly increasing sequence and one page per visit", () => {
  assert.deepEqual(restoreJourneyOutbox(JSON.stringify({ version: 1, events: [event(3), event(2)] })), []);
  assert.deepEqual(restoreJourneyOutbox(JSON.stringify({ version: 1, events: [event(2), { ...event(3), pageCode: "OWNER_REVIEW" }] })), []);
});

test("serialized outbox contains no tenant, actor, URL or browser identity", () => {
  const serialized = serializeJourneyOutbox([event(2)]);
  for (const forbidden of ["tenant", "actor", "email", "rawUrl", "userAgent", "ipAddress"]) assert.doesNotMatch(serialized, new RegExp(forbidden, "i"));
});
