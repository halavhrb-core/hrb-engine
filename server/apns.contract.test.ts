import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";

import { getApnsReadiness, isPermanentApnsTokenFailure } from "./native/apns";

function validPrivateKeyB64() {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  return Buffer.from(
    privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    "utf8"
  ).toString("base64");
}

describe("APNs configuration and safety", () => {
  it("fails closed when Apple credentials are missing", () => {
    const readiness = getApnsReadiness({});
    expect(readiness.ready).toBe(false);
    expect(readiness.missing).toContain("HRB_APNS_TEAM_ID");
    expect(readiness.missing).toContain("HRB_APNS_PRIVATE_KEY_B64");
    expect(JSON.stringify(readiness)).not.toContain("PRIVATE KEY-----");
  });

  it("accepts a complete sandbox configuration without exposing the key", () => {
    const privateKey = validPrivateKeyB64();
    const readiness = getApnsReadiness({
      HRB_APNS_TEAM_ID: "ABCDE12345",
      HRB_APNS_KEY_ID: "FGHIJ67890",
      HRB_APNS_PRIVATE_KEY_B64: privateKey,
      HRB_APNS_ENVIRONMENT: "sandbox",
      HRB_APNS_BUNDLE_ID: "com.halavhrb.hrb",
    });
    expect(readiness).toEqual({
      ready: true,
      environment: "sandbox",
      bundleId: "com.halavhrb.hrb",
      missing: [],
      invalid: [],
    });
    expect(JSON.stringify(readiness)).not.toContain(privateKey);
  });

  it("rejects an invalid environment or malformed private key", () => {
    const readiness = getApnsReadiness({
      HRB_APNS_TEAM_ID: "ABCDE12345",
      HRB_APNS_KEY_ID: "FGHIJ67890",
      HRB_APNS_PRIVATE_KEY_B64: Buffer.from("not-a-key").toString("base64"),
      HRB_APNS_ENVIRONMENT: "live",
    });
    expect(readiness.ready).toBe(false);
    expect(readiness.invalid).toContain("HRB_APNS_PRIVATE_KEY_B64");
    expect(readiness.invalid).toContain("HRB_APNS_ENVIRONMENT");
  });

  it("classifies permanent device-token rejection reasons", () => {
    expect(
      isPermanentApnsTokenFailure({
        ok: false,
        status: 410,
        reason: "Unregistered",
        retryable: false,
      })
    ).toBe(true);
    expect(
      isPermanentApnsTokenFailure({
        ok: false,
        status: 503,
        reason: "ServiceUnavailable",
        retryable: true,
      })
    ).toBe(false);
  });
});
