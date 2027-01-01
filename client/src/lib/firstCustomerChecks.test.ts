import { afterEach, describe, expect, it, vi } from "vitest";
import { readEntrySummary, summarizeEntry } from "./firstCustomerChecks";

afterEach(() => {
  vi.unstubAllGlobals();
});
describe("Madar first customer checks", () => {
  it("keeps unknown values distinct from confirmed missing configuration", () => {
    const { checks, release } = summarizeEntry(
      { release: { commit: "unknown" } },
      { google: { configured: "false" } },
      { phoneOtp: { configured: false } }
    );
    expect(release).toBeNull();
    expect(checks.map(c => c.ok)).toEqual([
      null,
      null,
      null,
      null,
      null,
      false,
    ]);
  });
  it("shows the running version and rejects trial policy drift", () => {
    const { checks, release } = summarizeEntry(
      { release: { commit: "a".repeat(40) } },
      undefined,
      undefined,
      {
        planCode: "FULL_PLATFORM_TRIAL",
        trialDays: 30,
        priceDuringTrial: 0,
        explicitAcceptanceRequired: true,
        paymentMethodRequiredDuringTrial: false,
        autoRenew: true,
      }
    );
    expect(checks[1].ok).toBe(false);
    expect(release).toBe("a".repeat(12));
  });
  it("retains healthy reads after a provider outage or degraded runtime", async () => {
    const request = vi.fn(async (path: string) => {
      if (path === "/api/auth/providers") throw Error("unavailable");
      if (path === "/ready")
        return Response.json(
          { dependencies: [{ name: "database", state: "ok" }] },
          { status: 503 }
        );
      if (path === "/api/auth/methods")
        return Response.json({ emailOtp: { configured: true } });
      return Response.json({
        planCode: "FULL_PLATFORM_TRIAL",
        trialDays: 30,
        priceDuringTrial: 0,
        explicitAcceptanceRequired: true,
        paymentMethodRequiredDuringTrial: false,
        autoRenew: false,
      });
    });
    vi.stubGlobal("fetch", request);
    const result = await readEntrySummary(new AbortController().signal);
    expect(result.checks.map(c => c.ok)).toEqual([
      true,
      true,
      null,
      null,
      true,
      null,
    ]);
    expect(request).toHaveBeenCalledTimes(4);
  });
});
