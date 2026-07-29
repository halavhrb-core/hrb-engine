export interface HealthResponse {
  readonly service: string;
  readonly status: "foundation-only";
  readonly externalIntegrationsEnabled: false;
}

export interface TenantContext {
  readonly tenantId: string;
  readonly branchId?: string;
  readonly actorId: string;
}
