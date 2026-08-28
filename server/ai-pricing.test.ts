import { describe, expect, it } from "vitest";
import { calculateAiCost } from "./_core/aiPricing";

describe("AI pricing modes", () => {
  it("calculates separate input and output token rates", () => {
    const result = calculateAiCost(
      {
        pricingMode: "token",
        inputCostPer1mTokensSar: 10,
        outputCostPer1mTokensSar: 40,
        costPer1kTokens: 999,
      },
      { promptTokens: 500_000, completionTokens: 250_000, totalTokens: 750_000 },
    );
    expect(result.billingUnit).toBe("token");
    expect(result.billableQuantity).toBe(750_000);
    expect(result.costSar).toBe(15);
  });

  it("keeps the legacy per-1000-token rate as a fallback", () => {
    const result = calculateAiCost(
      { pricingMode: "token", costPer1kTokens: 0.25 },
      { totalTokens: 4_000 },
    );
    expect(result.costSar).toBe(1);
    expect(result.costSource).toBe("configured_estimate");
  });

  it("bills per successful request", () => {
    const result = calculateAiCost(
      { pricingMode: "request", costPerRequestSar: 1.75 },
      { requestCount: 2 },
    );
    expect(result.billingUnit).toBe("request");
    expect(result.billableQuantity).toBe(2);
    expect(result.costSar).toBe(3.5);
  });

  it("bills audio by fractional minutes", () => {
    const result = calculateAiCost(
      { pricingMode: "minute", costPerMinuteSar: 0.6 },
      { durationSeconds: 90 },
    );
    expect(result.billingUnit).toBe("minute");
    expect(result.billableQuantity).toBe(1.5);
    expect(result.costSar).toBeCloseTo(0.9, 8);
  });

  it("prefers a provider-reported SAR cost over configured estimates", () => {
    const result = calculateAiCost(
      { pricingMode: "request", costPerRequestSar: 99 },
      { requestCount: 1, reportedCostSar: 2.125 },
    );
    expect(result.billingUnit).toBe("reported");
    expect(result.billableQuantity).toBe(1);
    expect(result.costSar).toBe(2.125);
    expect(result.costSource).toBe("provider_reported");
  });

  it("does not charge a failed request when quantity is zero", () => {
    const result = calculateAiCost(
      { pricingMode: "request", costPerRequestSar: 3 },
      { requestCount: 0 },
    );
    expect(result.costSar).toBe(0);
  });
});
