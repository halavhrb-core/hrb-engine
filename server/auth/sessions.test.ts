import { describe, expect, it } from "vitest";
import { validateAccessTokenPayload } from "./sessions";

const validClaims = {
  userId: 7,
  role: "operations_manager",
  tenantId: "42",
  sid: 19,
  jti: "d8ef8147-f83f-493c-8597-27673fa5a28e",
};

describe("session-backed access token claims", () => {
  it("accepts the complete signed session contract", () => {
    expect(validateAccessTokenPayload(validClaims)).toEqual(validClaims);
  });

  it("rejects tokens without a server session id or token id", () => {
    const { sid: _sid, ...withoutSid } = validClaims;
    const { jti: _jti, ...withoutJti } = validClaims;

    expect(validateAccessTokenPayload(withoutSid)).toBeNull();
    expect(validateAccessTokenPayload(withoutJti)).toBeNull();
  });

  it("rejects unsafe identifiers and empty authority claims", () => {
    expect(validateAccessTokenPayload({ ...validClaims, userId: 0 })).toBeNull();
    expect(validateAccessTokenPayload({ ...validClaims, sid: -1 })).toBeNull();
    expect(validateAccessTokenPayload({ ...validClaims, sid: "19" })).toBeNull();
    expect(validateAccessTokenPayload({ ...validClaims, tenantId: "   " })).toBeNull();
    expect(validateAccessTokenPayload({ ...validClaims, role: "" })).toBeNull();
  });

  it("normalizes surrounding whitespace in the signed tenant claim", () => {
    expect(validateAccessTokenPayload({ ...validClaims, tenantId: " 42 " })?.tenantId).toBe("42");
  });
});
