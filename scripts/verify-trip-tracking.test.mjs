import assert from "node:assert/strict";
import test from "node:test";
import { captureTime, GPS_FRESH_MS, markRecent, splitTracking } from "../shared/tripTrackingPolicy.ts";

const now = Date.parse("2026-12-17T02:10:00Z");
const base = { id: 7, status: "in_progress", vehicleId: 62, startedAt: new Date(now - 200_000) };
const point = (id, age, overrides = {}) => ({
  tripId: 7, vehicleId: 62, id, source: "device", tenantId: "A", recordedAt: new Date(now - age),
  latitude: "0.000", longitude: "0.000", speedKmh: "0.00", ...overrides,
});
function classify(rows, trip = {}, at = now) {
  return markRecent(rows, "A", { ...base, ...trip }, at);
}
function show(rows, at = now, updatedAt = now, online = true) {
  return splitTracking(rows, 7, at, updatedAt, online);
}
test("missing sensor time is explicitly historical", () => {
  const receipt = new Date(now);
  const obs = captureTime(undefined, receipt);
  assert.deepEqual(obs, { source: "manual", recordedAt: receipt });
  assert.equal(show(classify([point(1, 0, obs)])).recent, undefined);
});
test("offline upload preserves the capture time despite fresh receipt", () => {
  const date = new Date(now - 12 * 3600_000);
  const obs = captureTime(date, new Date(now));
  assert.deepEqual(obs, { source: "device", recordedAt: date });
  const result = show(classify([point(1, 0, obs)]));
  assert.equal(result.recent, undefined);
  assert.equal(result.history[0].recordedAt, date);
});
test("invalid or future sensor dates are refused", () => {
  for (const t of [now + 1, NaN]) assert.equal(captureTime(new Date(t), new Date(now)), null);
});
test("a fresh gateway observation at zero coordinates is valid", () => {
  const view = show(classify([point(1, 0, { source: "gateway" })], { status: "active" }));
  assert.equal(view.recent.speedKmh, "0.00");
  assert.equal(view.history.length, 0);
});
test("only one live row, deterministic for equal timestamps, no duplicate in history", () => {
  const rows = [point(2, 40000), point(6, 500), point(7, 500), point(8, 0, { source: "manual" })];
  const view = show(classify(rows));
  assert.equal(view.recent.id, 7);
  assert.deepEqual(view.history.map(row => row.id), [8, 6, 2]);
  assert.deepEqual(rows.map(row => row.id), [2, 6, 7, 8]);
});
test("unsorted rows cannot make an older point current", () => {
  assert.equal(show(classify([point(3, 0), point(4, 100)])).recent.id, 3);
});
test("exact deadline moves point back to history even without another HTTP response", () => {
  const result = classify([point(1, GPS_FRESH_MS - 1)]);
  assert.equal(show(result).recent.id, 1);
  assert.equal(show(result, now + 1).recent, undefined);
  assert.equal(show(result, now + 1).history.length, 1);
  assert.equal(classify([point(2, GPS_FRESH_MS)])[0].liveUntilMs, null);
});
test("late, pre-start, future, invalid and out-of-bounds readings are historical", () => {
  const rows = [point(1, 2000), point(2, -1), point(3, NaN), point(4, 0, { latitude: "91" }),
    point(5, 0, { longitude: "-180.1" }), point(6, 0, { latitude: "" })];
  const view = show(classify(rows, { startedAt: new Date(now - 1000) }));
  assert.equal(view.recent, undefined);
  assert.equal(view.history.length, rows.length);
});
test("wrong vehicle, estimated and manual sources are never live", () => {
  for (const override of [{ vehicleId: 89 }, { vehicleId: null }, { source: "manual" }, { source: "estimated" }, { source: "other" }]) {
    assert.equal(show(classify([point(1, 0, override)])).recent, undefined);
  }
});
test("planned, cancelled, completed and unassigned trips cannot report live readings", () => {
  for (const trip of [{ status: "planned" }, { status: "cancelled" }, { status: "completed" }, { vehicleId: null }]) {
    assert.equal(show(classify([point(1, 0)], trip)).recent, undefined);
  }
});
test("a different tenant or trip never appears in either result", () => {
  const rows = [point(1, 2000, { tenantId: "B" }), point(2, 0, { tripId: 8 })];
  assert.deepEqual(classify(rows), []);
  assert.deepEqual(show([point(3, 0, { tripId: 8, liveUntilMs: now + 1 })]), { recent: undefined, history: [] });
});
test("offline, stale cache, backward clock and legacy response all fail closed", () => {
  const rows = classify([point(1, 0)]);
  for (const result of [show(rows, now, now, false), show(rows, now, now - GPS_FRESH_MS),
      show(rows, now - 1), show(rows, now, now + 1), show([point(1, 0)])]) {
    assert.equal(result.recent, undefined);
    assert.equal(result.history.length, 1);
  }
});
