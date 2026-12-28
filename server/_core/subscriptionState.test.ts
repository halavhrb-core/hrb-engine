import { describe, it, expect } from "vitest";
import { effectiveSubscription } from "./subscriptionState";

describe("one subscription decision for signup, activation and admission", () => {
  const now = Date.UTC(2026, 11, 28);
  it("keeps a missing record distinct from a trial", () => {
    expect(effectiveSubscription(undefined, now)).toMatchObject({
      status: "SUBSCRIPTION_REQUIRED",
      entitled: false,
    });
  });
  it.each([
    "PENDING",
    "CANCELLED",
    "EXPIRED",
    "SUSPENDED",
    "PAST_DUE",
    "unknown",
  ])("does not grant %s even with a future end", status => {
    expect(
      effectiveSubscription({ status, trial_end: new Date(now + 60_000) }, now)
    ).toMatchObject({ entitled: false, daysRemaining: 0 });
  });
  it("does not count the old trial on a paid plan", () => {
    expect(
      effectiveSubscription(
        { status: "ACTIVE", trial_end: new Date(now + 1) },
        now
      )
    ).toMatchObject({ entitled: true, status: "ACTIVE", daysRemaining: 0 });
  });
  it.each([null, "invalid"])(
    "rejects a trial with unusable end %s",
    trial_end => {
      expect(
        effectiveSubscription({ status: "TRIAL", trial_end }, now)
      ).toMatchObject({
        status: "UNAVAILABLE",
        entitled: false,
        paymentRequiredNow: false,
      });
    }
  );
  it("expires exactly at the stored instant and rounds the last partial day up", () => {
    const trial = { status: "TRIAL", trial_end: new Date(now).toISOString() };
    expect(effectiveSubscription(trial, now - 1)).toMatchObject({
      entitled: true,
      daysRemaining: 1,
    });
    expect(effectiveSubscription(trial, now)).toMatchObject({
      entitled: false,
      daysRemaining: 0,
      status: "PAYMENT_REQUIRED",
    });
  });
});
