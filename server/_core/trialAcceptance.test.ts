import { describe, expect, it } from "vitest";
import { TRIAL_TERMS_VERSION } from "@shared/trialTerms";
import { captureTrialAcceptance, isTrialAcceptance } from "./trialAcceptance";

const terms = { termsAccepted: true, termsVersion: TRIAL_TERMS_VERSION };
function request(body: Record<string, unknown>, site = "same-origin", origin = "https://hrb.it.com") {
  return { body, query: body, get: (key: string) => key === "origin" ? origin : site } as unknown as Parameters<typeof captureTrialAcceptance>[0];
}

describe("Madar trial consent", () => {
  it("issues a fresh server timestamp and ignores client identity, time and version metadata", () => {
    const receipt = captureTrialAcceptance(request({ ...terms, acceptedAt: "yesterday", tenantId: "wrong" }));
    expect(receipt).toEqual({ accepted: true, version: TRIAL_TERMS_VERSION, acceptedAt: expect.any(String) });
    expect(isTrialAcceptance(receipt)).toBe(true);
  });
  it.each([{}, { ...terms, termsAccepted: false }, { ...terms, termsAccepted: "true" },
    { ...terms, termsVersion: "previous" }, { ...terms, termsAccepted: 1 }])("rejects absent or malformed consent %j", body => {
    expect(captureTrialAcceptance(request(body))).toBeUndefined();
  });
  it("rejects cross-origin form submissions even with the correct version", () => {
    expect(captureTrialAcceptance(request(terms, "same-site"))).toBeUndefined();
    expect(captureTrialAcceptance(request(terms, "same-origin", "https://example.invalid"))).toBeUndefined();
  });
  it("only accepts the visible OAuth signup flow from this origin", () => {
    const params = { ...terms, termsAccepted: "true" };
    expect(isTrialAcceptance(captureTrialAcceptance(request(params), true))).toBe(true);
    for (const site of ["none", "same-site", "cross-site", ""])
      expect(captureTrialAcceptance(request(params, site), true)).toBeUndefined();
    expect(captureTrialAcceptance(request({ ...params, termsAccepted: ["true"] }), true)).toBeUndefined();
  });
  it("fails closed for expired or superseded receipts", () => {
    const receipt = captureTrialAcceptance(request(terms));
    for (const acceptedAt of ["invalid", new Date(Date.now()-660_000).toISOString(), new Date(Date.now()+60_000).toISOString()])
      expect(isTrialAcceptance({ ...receipt, acceptedAt })).toBe(false);
    expect(isTrialAcceptance({ ...receipt, version: "previous" })).toBe(false);
    expect(isTrialAcceptance(undefined)).toBe(false);
  });
});
