import { afterEach, describe, expect, it } from "vitest";
import { getFleetPositions, getGpsReadiness, getVehiclePosition } from "./gps";
import { activateCoverage, getInsuranceReadiness, verifyCoverage } from "./insurance";

const KEYS = ["GPS_PROVIDER_URL", "GPS_API_KEY", "INSURANCE_PROVIDER_URL", "INSURANCE_API_KEY", "INSURANCE_POLICY_ID"] as const;
const original = new Map(KEYS.map(key => [key, process.env[key]]));

afterEach(() => {
  for (const key of KEYS) {
    const value = original.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("operational adapters fail closed", () => {
  it("does not fabricate a GPS position or fleet feed", async () => {
    delete process.env.GPS_PROVIDER_URL;
    delete process.env.GPS_API_KEY;
    expect(getGpsReadiness().canClaimLiveService).toBe(false);
    await expect(getVehiclePosition("vehicle-1")).resolves.toBeNull();
    await expect(getFleetPositions("burq-ghaith")).resolves.toEqual([]);
  });

  it("does not issue or verify insurance cover through the generic adapter", async () => {
    process.env.INSURANCE_PROVIDER_URL = "https://insurer.example.sa";
    process.env.INSURANCE_API_KEY = "test-key";
    process.env.INSURANCE_POLICY_ID = "policy-test";
    expect(getInsuranceReadiness().canAcceptOperationalData).toBe(false);
    const activation = await activateCoverage({
      shipmentId: "shipment-1",
      policyId: "policy-test",
      coverageAmount: 1_000_000,
      origin: "Riyadh",
      destination: "Jeddah",
      goodsDescription: "test only",
      vehiclePlate: "R 1",
    });
    expect(activation).toEqual(expect.objectContaining({ success: false }));
    expect(activation.certificateId).toBeUndefined();
    await expect(verifyCoverage("unverified-certificate")).resolves.toEqual({ active: false });
  });
});
