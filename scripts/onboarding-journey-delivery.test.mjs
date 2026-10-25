import assert from "node:assert/strict";
import test from "node:test";
import { JourneyDeliveryQueue, JOURNEY_OUTBOX_LIMIT, JOURNEY_OUTBOX_STORAGE_KEY } from "../client/src/onboarding/journeyOutbox.ts";

const visitId = "5f8c0b40-87b0-4f45-8c27-b8ce84a4c214";
const event = (sequence, eventType = "STOPPED", reasonCode = "PAGE_HIDDEN") => ({
  visitId, pageCode: "SCAN_DRAFT", sequence, eventType, reasonCode,
});

class MemoryStorage {
  values = new Map();
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, value); }
  removeItem(key) { this.values.delete(key); }
}

test("does not persist a visit until STARTED has a server receipt", () => {
  const storage = new MemoryStorage();
  const queue = new JourneyDeliveryQueue(storage);
  assert.equal(queue.enqueue(event(1, "STARTED", null)), true);
  assert.equal(storage.getItem(JOURNEY_OUTBOX_STORAGE_KEY), null);
});

test("persists a later event immediately after STARTED acknowledgement", () => {
  const storage = new MemoryStorage();
  const queue = new JourneyDeliveryQueue(storage);
  queue.enqueue(event(1, "STARTED", null));
  assert.equal(queue.acknowledgeHead().eventType, "STARTED");
  queue.enqueue(event(2));
  assert.match(storage.getItem(JOURNEY_OUTBOX_STORAGE_KEY), /\"sequence\":2/);
});

test("restores and clears one exact continuation across a same-tab reload", () => {
  const storage = new MemoryStorage();
  const firstPage = new JourneyDeliveryQueue(storage);
  firstPage.enqueue(event(1, "STARTED", null));
  firstPage.acknowledgeHead();
  firstPage.enqueue(event(2));
  const reloadedPage = new JourneyDeliveryQueue(storage);
  assert.deepEqual(reloadedPage.head(), event(2));
  assert.equal(reloadedPage.acknowledgeHead().sequence, 2);
  assert.equal(storage.getItem(JOURNEY_OUTBOX_STORAGE_KEY), null);
});

test("discards every queued continuation for a rejected visit", () => {
  const storage = new MemoryStorage();
  const queue = new JourneyDeliveryQueue(storage);
  queue.enqueue(event(1, "STARTED", null));
  queue.acknowledgeHead();
  queue.enqueue(event(2));
  queue.enqueue(event(3, "COMPLETED", null));
  assert.equal(queue.discardHeadVisit(), visitId);
  assert.equal(queue.size(), 0);
  assert.equal(storage.getItem(JOURNEY_OUTBOX_STORAGE_KEY), null);
});

test("rejects queue overflow without incrementing or dropping the ordered head", () => {
  const storage = new MemoryStorage();
  const queue = new JourneyDeliveryQueue(storage);
  for (let index = 0; index < JOURNEY_OUTBOX_LIMIT; index++) {
    assert.equal(queue.enqueue({ ...event(index + 1), visitId: `5f8c0b40-87b0-4f45-8c27-${String(index).padStart(12, "0")}` }), true);
  }
  const head = queue.head();
  assert.equal(queue.enqueue(event(999)), false);
  assert.deepEqual(queue.head(), head);
  assert.equal(queue.size(), JOURNEY_OUTBOX_LIMIT);
});

test("removes corrupt saved data instead of sending it", () => {
  const storage = new MemoryStorage();
  storage.setItem(JOURNEY_OUTBOX_STORAGE_KEY, JSON.stringify({ tenantId: 1, events: [event(2)] }));
  const queue = new JourneyDeliveryQueue(storage);
  assert.equal(queue.head(), null);
  assert.equal(storage.getItem(JOURNEY_OUTBOX_STORAGE_KEY), null);
});

test("keeps in-memory delivery available when browser storage is denied", () => {
  const denied = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("denied"); }, removeItem() { throw new Error("denied"); } };
  const queue = new JourneyDeliveryQueue(denied);
  assert.equal(queue.enqueue(event(1, "STARTED", null)), true);
  assert.deepEqual(queue.head(), event(1, "STARTED", null));
  assert.equal(queue.acknowledgeHead().sequence, 1);
});
