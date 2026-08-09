import type { HealthResponse } from "@hrb/contracts";

export function health(): HealthResponse {
  return {
    service: "hrb-financial-api",
    status: "foundation-only",
    externalIntegrationsEnabled: false
  };
}
