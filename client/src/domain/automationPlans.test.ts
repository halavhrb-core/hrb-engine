import { describe, expect, it } from "vitest";
import { availableActions, canReserveAction, quotaPercent } from "./automationPlans";

describe("automation quota safety", () => {
  it("uses the stricter daily allowance", () => {
    expect(availableActions({ monthlyLimit: 1000, monthlyUsed: 100, dailyLimit: 50, dailyUsed: 12, reserved: 3 })).toBe(38);
  });
  it("never exposes negative availability", () => {
    expect(availableActions({ monthlyLimit: 1000, monthlyUsed: 1000, dailyLimit: 50, dailyUsed: 0, reserved: 0 })).toBe(0);
  });
  it("rejects invalid or excessive reservations", () => {
    const quota = { monthlyLimit: 1000, monthlyUsed: 995, dailyLimit: 50, dailyUsed: 2, reserved: 2 };
    expect(canReserveAction(quota, 3)).toBe(true);
    expect(canReserveAction(quota, 4)).toBe(false);
    expect(canReserveAction(quota, 0)).toBe(false);
  });
  it("counts reserved work in visible usage", () => {
    expect(quotaPercent({ monthlyLimit: 1000, monthlyUsed: 495, dailyLimit: 50, dailyUsed: 0, reserved: 5 })).toBe(50);
  });
});
