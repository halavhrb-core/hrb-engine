import assert from "node:assert/strict";
import test from "node:test";
import { costHalala, pairReady, previewDispatch } from "../shared/tripDispatch.ts";

const now = Date.parse("2026-12-17T00:00:00Z");
const vehicle = (id = 1, extra = {}) => ({
  id, tenantId: "A", status: "active", assignedDriverId: null, maxPayloadKg: 500, type: "truck", ...extra,
});
const driver = (id = 10, extra = {}) => ({
  id, tenantId: "A", status: "available", assignedVehicleId: null, ...extra,
});
const job = (offsetMin = 0, extra = {}) => ({
  startMs: now + offsetMin * 60_000, durationMin: 60, distanceM: 12_500, payloadKg: 400, vehicleType: "truck", ...extra,
});
const rates = { perKmHalala: 125, perHourHalala: 3000 };
const run = (jobs = [job()], fleet = [vehicle()], staff = [driver()], booked = []) =>
  previewDispatch("A", fleet, staff, booked, jobs, rates, now);

test("cost is rounded once to integer halalas, half up", () => {
  assert.equal(costHalala(job(), rates), 4563);
  assert.equal(costHalala(job(0, { durationMin: 15, distanceM: 250 }), { perKmHalala: 1, perHourHalala: 1 }), 1);
  assert.equal(costHalala(job(), { perKmHalala: 0, perHourHalala: 0 }), 0);
});
test("invalid prices, time, duration, payload, distance and batch size fail", () => {
  for (const bad of [-1, NaN, Infinity, 3.25, 1_000_001]) {
    assert.throws(() => costHalala(job(), { ...rates, perKmHalala: bad }), RangeError);
  }
  for (const extra of [{ durationMin: 0 }, { payloadKg: -1 }, { distanceM: 0 }, { startMs: now - 1 }, { startMs: now + 367 * 86400_000 }]) {
    assert.throws(() => run([job(0, extra)]), RangeError);
  }
  assert.throws(() => run([]), RangeError);
  assert.throws(() => run(Array.from({ length: 31 }, () => job())), RangeError);
});
test("earliest first, no resource double booking, exact end reusable", () => {
  const jobs = [job(60), job(20), job(0)];
  const plan = run(jobs);
  assert.deepEqual(plan.map(r => r.index), [2, 1, 0]);
  assert.deepEqual(plan.map(r => r.driverId), [10, null, 10]);
  assert.deepEqual(plan.map(r => r.vehicleId), [1, null, 1]);
  assert.equal(plan[0].endMs, plan[2].startMs);
  assert.equal(jobs[0].startMs, now + 3600_000);
});
test("one driver cannot drive two vehicles and two drivers cannot share one vehicle", () => {
  const jobs = [job(), job(1)];
  assert.equal(run(jobs, [vehicle(), vehicle(2)])[1].vehicleId, null);
  assert.equal(run(jobs, undefined, [driver(), driver(11)])[1].driverId, null);
});
test("heavier loads first, minimum adequate capacity and deterministic order", () => {
  const jobs = [job(), job(0, { payloadKg: 600 })];
  const fleet = [vehicle(4, { maxPayloadKg: 600 }), vehicle(2), vehicle(9, { maxPayloadKg: 1200 })];
  const staff = [driver(21), driver(10)];
  const plan = run(jobs, fleet, staff);
  assert.deepEqual(plan.map(r => [r.index, r.vehicleId, r.driverId]), [[1, 4, 10], [0, 2, 21]]);
  assert.deepEqual(plan, run(jobs, [...fleet].reverse(), [...staff].reverse()));
});
test("unfit, undersized, unknown payload and wrong type do not qualify", () => {
  for (const extra of [{ status: "maintenance" }, { status: "idle" }, { status: "retired" }, { maxPayloadKg: null },
      { maxPayloadKg: 399 }, { type: "van" }]) {
    assert.equal(run(undefined, [vehicle(1, extra)])[0].vehicleId, null);
  }
});
test("reject both directions of assignment conflicts and busy drivers", () => {
  assert.equal(pairReady(vehicle(), driver(10, { assignedVehicleId: 2 })), false);
  assert.equal(pairReady(vehicle(1, { assignedDriverId: 11 }), driver()), false);
  for (const status of ["suspended", "off_duty", "on_trip"]) {
    assert.equal(pairReady(vehicle(), driver(10, { status })), false);
  }
  assert.equal(run(undefined, undefined, [driver(), driver(11, { assignedVehicleId: 1 })])[0].driverId, 11);
});
test("undated reservations are conservative, released trips do not block", () => {
  for (const status of ["active", "in_progress", "planned", "completed", "cancelled"]) {
    for (const pair of [{ driverId: 10, vehicleId: null }, { driverId: null, vehicleId: 1 }]) {
      const row = run(undefined, undefined, undefined, [{ tenantId: "A", status, ...pair }])[0];
      assert.equal(row.vehicleId, ["completed", "cancelled"].includes(status) ? 1 : null);
    }
  }
});
test("no cross-tenant staff, vehicles or booking interference", () => {
  const foreign = { tenantId: "B" };
  assert.equal(run(undefined, [vehicle(1, foreign)])[0].vehicleId, null);
  assert.equal(run(undefined, undefined, [driver(10, foreign)])[0].driverId, null);
  const booked = [{ ...foreign, status: "active", driverId: 10, vehicleId: 1 }];
  assert.equal(run(undefined, undefined, undefined, booked)[0].driverId, 10);
});
test("repeated planning produces identical results without consuming inventory", () => {
  const input = Object.freeze([Object.freeze(job())]);
  const fleet = Object.freeze([Object.freeze(vehicle())]);
  const staff = Object.freeze([Object.freeze(driver())]);
  assert.deepEqual(run(input, fleet, staff), run(input, fleet, staff));
});
