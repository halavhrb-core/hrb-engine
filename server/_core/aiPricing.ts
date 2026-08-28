export type AiPricingMode = "token" | "request" | "minute";

export interface AiProviderPricing {
  pricingMode?: string | null;
  costPer1kTokens?: number | string | null;
  costPerRequestSar?: number | string | null;
  costPerMinuteSar?: number | string | null;
  inputCostPer1mTokensSar?: number | string | null;
  outputCostPer1mTokensSar?: number | string | null;
}

export interface AiBillableUsage {
  promptTokens?: number;
  completionTokens?: number;
  totalTokens?: number;
  requestCount?: number;
  durationSeconds?: number;
  reportedCostSar?: number;
}

export interface AiCostResult {
  billingUnit: "token" | "request" | "minute" | "reported";
  billableQuantity: number;
  costSar: number;
  costSource: "provider_reported" | "configured_estimate";
}

function nonNegative(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

export function calculateAiCost(
  pricing: AiProviderPricing,
  usage: AiBillableUsage,
): AiCostResult {
  const reported = nonNegative(usage.reportedCostSar);
  if (reported > 0) {
    return {
      billingUnit: "reported",
      billableQuantity: 1,
      costSar: reported,
      costSource: "provider_reported",
    };
  }

  const mode: AiPricingMode =
    pricing.pricingMode === "request" || pricing.pricingMode === "minute"
      ? pricing.pricingMode
      : "token";

  if (mode === "request") {
    const quantity = Math.max(0, usage.requestCount ?? 1);
    return {
      billingUnit: "request",
      billableQuantity: quantity,
      costSar: quantity * nonNegative(pricing.costPerRequestSar),
      costSource: "configured_estimate",
    };
  }

  if (mode === "minute") {
    const quantity = Math.max(0, usage.durationSeconds ?? 0) / 60;
    return {
      billingUnit: "minute",
      billableQuantity: quantity,
      costSar: quantity * nonNegative(pricing.costPerMinuteSar),
      costSource: "configured_estimate",
    };
  }

  const promptTokens = nonNegative(usage.promptTokens);
  const completionTokens = nonNegative(usage.completionTokens);
  const totalTokens =
    nonNegative(usage.totalTokens) || promptTokens + completionTokens;
  const inputPerMillion = nonNegative(pricing.inputCostPer1mTokensSar);
  const outputPerMillion = nonNegative(pricing.outputCostPer1mTokensSar);
  const hasDirectionalRates = inputPerMillion > 0 || outputPerMillion > 0;
  const costSar = hasDirectionalRates
    ? (promptTokens / 1_000_000) * inputPerMillion +
      (completionTokens / 1_000_000) * outputPerMillion
    : (totalTokens / 1_000) * nonNegative(pricing.costPer1kTokens);

  return {
    billingUnit: "token",
    billableQuantity: totalTokens,
    costSar,
    costSource: "configured_estimate",
  };
}
