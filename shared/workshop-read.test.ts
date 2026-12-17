import assert from "node:assert/strict";
import { test } from "vitest";
import { workshopAccess, workshopRow } from "./workshop-read";

const modules = ["maintenance","inventory","logistics","locations","accounting"];
const grants = ["inventory","fleet","locations","accounting"];
const full = workshopAccess(modules, grants);
const limited = workshopAccess(["maintenance","inventory"], ["inventory"]);
const line = { id: "12", name: "TEST PART", price: "0.29", quantity: 3, reservation: "issued" };
const order = {
  id: "9007199254740993", work_order_number: "TEST-W", status: "completed",
  plate: "TEST-PLATE", asset_number: "TEST-ASSET", lines: [line],
};

test("maintenance package, inventory permission and applicable extra permissions", () => {
  assert.ok(full.read && full.fleet && full.assets && full.pricing);
  assert.ok(limited.read && !limited.fleet && !limited.assets && !limited.pricing);
  assert.equal(workshopAccess(["inventory"], grants).read, false);
  assert.equal(workshopAccess(modules, ["fleet"]).read, false);
  assert.equal(workshopAccess(modules, ["inventory","locations"]).assets, false);
});

test("preserves identifiers and exact halalas independently from a stock valuation or labor", () => {
  const result = workshopRow(order, full);
  assert.equal(result.id, order.id);
  assert.equal(result.lines[0].amount, "0.87");
  const large = workshopRow({ ...order, lines: [{...line, price:"999999999999.99", quantity:1000000}] }, full);
  assert.equal(large.lines[0].amount, "999999999999990000.00");
  assert.equal(result.assetCandidate, order.asset_number);
  assert.equal(result.state, "اكتمل العمل");
  assert.ok(!("delivered" in result) && !("labor" in result));
});

test("restricted roles cannot see prices, plates or possible asset matches", () => {
  const result = workshopRow(order, limited);
  assert.equal(result.lines[0].amount, null);
  assert.equal(result.plate, null);
  assert.equal(result.assetCandidate, null);
  assert.throws(() => workshopRow(order, { ...limited, read: false }));
});

test("missing reservation is not an issue receipt, missing lines and bad numbers fail closed", () => {
  assert.equal(workshopRow({ ...order, lines: [{ ...line, reservation: null }] },full).lines[0].reservation, null);
  assert.throws(() => workshopRow({ ...order, lines: null }, full));
  for (const patch of [{ price: "0.001" }, { quantity: 0 }, { price: null }, { reservation: "invalid" }]) {
    assert.throws(() => workshopRow({ ...order, lines: [{ ...line, ...patch }] }, full));
  }
});
