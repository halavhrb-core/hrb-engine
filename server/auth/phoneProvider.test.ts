import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { normalizeSaudiMobile, phoneProviderConfigured, sendPhoneChallenge, verifyPhoneChallenge } from "./phoneProvider";

const mobile = "+966500000000";
const id = "17a7a12e-3986-4177-bdab-bd8793577471";
const request = vi.fn();
beforeEach(() => {
  vi.stubGlobal("fetch", request);
  vi.stubEnv("HRB_PHONE_LOGIN_ENABLED", "true");
  vi.stubEnv("TAQNYAT_API_KEY", "synthetic-test-value");
  vi.stubEnv("TAQNYAT_SENDER", "TEST");
});
afterEach(() => {
  request.mockReset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
describe("Verified SMS", () => {
  it("normalizes Saudi mobile numbers without coercing account identifiers", () => {
    for (const input of ["٠٥٠٠٠٠٠٠٠٠", "+966 50-000-0000", "00966500000000", "۰۵۰۰۰۰۰۰۰۰"]) {
      expect(normalizeSaudiMobile(input)).toBe(mobile);
    }
    for (const input of [966500000000, "+965500000000", "05000000", "0555555555x", {}, "0111111111"]) {
      expect(normalizeSaudiMobile(input)).toBeNull();
    }
  });
  it("requires opt-in and provider settings before sending", async () => {
    vi.stubEnv("HRB_PHONE_LOGIN_ENABLED", "false");
    expect(await sendPhoneChallenge(mobile, id)).toBe(false);
    vi.stubEnv("HRB_PHONE_LOGIN_ENABLED", "true");
    vi.stubEnv("TAQNYAT_SENDER", " ");
    expect(phoneProviderConfigured()).toBe(false);
    expect(await sendPhoneChallenge(mobile, id)).toBe(false);
    expect(request).not.toHaveBeenCalled();
  });
  it("binds the exact request to a successful check, including leading zeroes", async () => {
    request.mockResolvedValueOnce(new Response("5")).mockResolvedValueOnce(new Response("10"));
    expect(await sendPhoneChallenge(mobile, id)).toBe(true);
    expect(await verifyPhoneChallenge(mobile, id, "0412")).toBe(true);
    expect(request.mock.calls[0][0]).toBe("https://api.taqnyat.sa/verify.php");
    const [send, check] = request.mock.calls.map(([, opts]) => {
      expect(opts.redirect).toBe("error");
      return JSON.parse(opts.body)[0];
    });
    expect(send).toMatchObject({ method: "sms", numbers: [mobile.slice(1)], requestId: id });
    expect(send.activeKey).toBeUndefined();
    expect(check).toEqual({ ...send, activeKey: "0412" });
  });
  it("fails closed on an invalid code, a stale success, an error or a timeout", async () => {
    expect(await verifyPhoneChallenge(mobile, id, "")).toBe(false);
    expect(await sendPhoneChallenge(mobile, "bad")).toBe(false);
    expect(request).not.toHaveBeenCalled();
    for (const value of ["5", "10 error", "13", "19", '{"success":true}']) {
      request.mockResolvedValueOnce(new Response(value));
      expect(await verifyPhoneChallenge(mobile, id, "1234")).toBe(false);
    }
    request.mockResolvedValueOnce(new Response("10", { status: 403 })).mockRejectedValueOnce(new Error());
    expect(await verifyPhoneChallenge(mobile, id, "1234")).toBe(false);
    expect(await verifyPhoneChallenge(mobile, id, "1234")).toBe(false);
  });
});
