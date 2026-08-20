import { afterEach, describe, expect, it } from "vitest";
import {
  __operationalReadinessTestOnly,
  assertOperationalDataAdmission,
  getOperationalReadiness,
} from "./operationalReadiness";

type ConnectorEnv = "GPS_PROVIDER_URL" | "GPS_API_KEY" | "INSURANCE_PROVIDER_URL" | "INSURANCE_API_KEY" | "INSURANCE_POLICY_ID";
const KEYS: ConnectorEnv[] = [
  "GPS_PROVIDER_URL",
  "GPS_API_KEY",
  "INSURANCE_PROVIDER_URL",
  "INSURANCE_API_KEY",
  "INSURANCE_POLICY_ID",
];
const original = new Map(KEYS.map(key => [key, process.env[key]]));

afterEach(() => {
  for (const key of KEYS) {
    const value = original.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("operational connector readiness", () => {
  it("blocks GPS admission when provider credentials are absent", () => {
    delete process.env.GPS_PROVIDER_URL;
    delete process.env.GPS_API_KEY;
    const readiness = getOperationalReadiness("gps");
    expect(readiness.admissionState).toBe("BLOCKED");
    expect(readiness.canAcceptOperationalData).toBe(false);
    expect(readiness.canClaimLiveService).toBe(false);
    expect(() => assertOperationalDataAdmission("gps")).toThrow(/GPS_DATA_ADMISSION_BLOCKED/);
  });

  it("treats configuration alone as prepared, never as live GPS", () => {
    process.env.GPS_PROVIDER_URL = "https://provider.example.sa";
    process.env.GPS_API_KEY = "test-key";
    const readiness = getOperationalReadiness("gps");
    expect(readiness.admissionState).toBe("PREPARED");
    expect(readiness.canAcceptOperationalData).toBe(false);
    expect(readiness.canClaimLiveService).toBe(false);
  });

  it("blocks insurance admission until a provider-specific verified receipt exists", () => {
    process.env.INSURANCE_PROVIDER_URL = "https://insurer.example.sa";
    process.env.INSURANCE_API_KEY = "test-key";
    process.env.INSURANCE_POLICY_ID = "policy-test";
    const readiness = getOperationalReadiness("insurance");
    expect(readiness.admissionState).toBe("PREPARED");
    expect(readiness.canAcceptOperationalData).toBe(false);
    expect(() => assertOperationalDataAdmission("insurance")).toThrow(/INSURANCE_DATA_ADMISSION_BLOCKED/);
  });

  it("rejects loopback and non-HTTPS provider endpoints", () => {
    expect(__operationalReadinessTestOnly.validExternalUrl("http://provider.example.sa")).toBe(false);
    expect(__operationalReadinessTestOnly.validExternalUrl("https://127.0.0.1/internal")).toBe(false);
    expect(__operationalReadinessTestOnly.validExternalUrl("https://provider.example.sa")).toBe(true);
  });
});
