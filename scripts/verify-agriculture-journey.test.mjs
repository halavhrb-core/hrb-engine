import assert from "node:assert/strict";
import test from "node:test";
import { createSyntheticCropVerifier } from "../server/agricultureJourneyProof.ts";

function fixture(tenant = 101) {
  return {
    contractVersion: "hrb.sector-value-proof.v1", sector: "AGRICULTURE", synthetic: true,
    field: { id: 11, tenant_id: tenant, field_code: "FIELD-1", is_active: true },
    cycle: {
      id: 21, tenant_id: tenant, field_id: 11, cycle_code: "CYCLE-1",
      crop_type: "Synthetic crop", cultivation_mode: "SEASONAL",
      planted_at: "2028-02-29", expected_harvest_at: "2028-06-01",
    },
  };
}

test("a plan is not a physical harvest or a database receipt", () => {
  const data = fixture();
  const before = structuredClone(data);
  assert.deepEqual(createSyntheticCropVerifier()(101, data), {
    status: "PROVED_SYNTHETIC", sector: "AGRICULTURE",
    stages: ["ACTIVE_FIELD", "CROP_CYCLE", "HARVEST_PLAN"],
    harvestObserved: false, databaseVerified: false, customerDataWritten: false,
  });
  assert.deepEqual(data, before);
});

test("same local codes and IDs in A and B are isolated", () => {
  const verify = createSyntheticCropVerifier();
  assert.throws(() => verify(101, fixture(202)), /TENANT_MISMATCH/);
  for (const tenant of [101, 202]) {
    assert.equal(verify(tenant, fixture(tenant)).status, "PROVED_SYNTHETIC");
    assert.throws(() => verify(tenant, fixture(tenant)), /CYCLE_REPLAY/);
  }
});

test("neither changing one identity nor a rejected attempt bypasses replay", () => {
  const verify = createSyntheticCropVerifier();
  verify(101, fixture());
  const alt = fixture();
  alt.cycle.id++;
  assert.throws(() => verify(101, alt), /CYCLE_REPLAY/);
  const changed = fixture();
  changed.cycle.cycle_code = "CYCLE-2";
  assert.throws(() => verify(101, changed), /CYCLE_REPLAY/);
  alt.cycle.cycle_code = "CYCLE-2";
  assert.equal(verify(101, alt).status, "PROVED_SYNTHETIC");
});

for (const [label, change, code] of [
  ["cycle B on field A", d => d.cycle.tenant_id = 202, "TENANT_MISMATCH"],
  ["field B on cycle A", d => d.field.tenant_id = 202, "TENANT_MISMATCH"],
  ["string tenant", d => d.field.tenant_id = "101", "TENANT_MISMATCH"],
  ["wrong field", d => d.cycle.field_id++, "ACTIVE_FIELD_REQUIRED"],
  ["inactive field", d => d.field.is_active = false, "ACTIVE_FIELD_REQUIRED"],
  ["truthy activation", d => d.field.is_active = "true", "ACTIVE_FIELD_REQUIRED"],
  ["real input flag", d => d.synthetic = false, "SYNTHETIC_AGRICULTURE_ONLY"],
  ["wrong sector", d => d.sector = "RETAIL", "SYNTHETIC_AGRICULTURE_ONLY"],
  ["wrong version", d => d.contractVersion = "v0", "SYNTHETIC_AGRICULTURE_ONLY"],
  ["bad ID", d => d.cycle.id = Number.MAX_SAFE_INTEGER + 1, "INVALID_ID"],
  ["uncanonical cycle", d => d.cycle.cycle_code = "cycle-1", "INVALID_CODE"],
  ["empty field", d => d.field.field_code = " ", "INVALID_CODE"],
  ["control character", d => d.cycle.cycle_code = "A\nB", "INVALID_CODE"],
  ["wrong mode", d => d.cycle.cultivation_mode = "OTHER", "INVALID_MODE"],
  ["missing crop", d => d.cycle.crop_type = "", "INVALID_CROP"],
  ["incomplete plan", d => delete d.cycle.expected_harvest_at, "PLAN_DATES_REQUIRED"],
  ["nonexistent date", d => d.cycle.planted_at = "2027-02-29", "INVALID_PLANTING_DATE"],
  ["time instead of date", d => d.cycle.expected_harvest_at = 1770000000, "INVALID_HARVEST_DATE"],
  ["reverse time", d => d.cycle.expected_harvest_at = "2028-02-28", "HARVEST_BEFORE_PLANTING"],
  ["missing field", d => d.field = null, "INVALID_RECORD"],
]) {
  test(label + " rejected without consuming a valid retry", () => {
    const verify = createSyntheticCropVerifier();
    const d = fixture();
    change(d);
    assert.throws(() => verify(101, d), {message: code});
    assert.equal(verify(101, fixture()).status, "PROVED_SYNTHETIC");
  });
}

test("bounded verifier rejects overflow without losing previous identities", () => {
  const verify = createSyntheticCropVerifier();
  for (let t = 1; t <= 1024; t++) verify(t, fixture(t));
  assert.throws(() => verify(1025, fixture(1025)), /SYNTHETIC_RUN_FULL/);
  assert.throws(() => verify(1, fixture(1)), /CYCLE_REPLAY/);
});
