import type { AuditEvent } from "./contracts";
import type { AuditTrail } from "./auditTrail";
import type { JobEngine, ServiceJob } from "./jobEngine";
import type { ServiceCatalog } from "./serviceCatalog";

export interface ServiceRequest {
  requestId: string;
  tenantId: string;
  userId: string;
  serviceKey: string;
  idempotencyKey: string;
  permissions: readonly string[];
  approvalRequired: boolean;
  estimatedCostMinor: number;
  currency: string;
  maxAttempts?: number;
}

export interface QuotaPolicy {
  assertWithinLimit(
    tenantId: string,
    estimatedCostMinor: number,
    currency: string
  ): Promise<void>;
}

export class ServiceRequestDeniedError extends Error {
  constructor(
    public readonly code: "SERVICE_NOT_ENABLED" | "PERMISSION_DENIED"
  ) {
    super(code);
    this.name = "ServiceRequestDeniedError";
  }
}

export class ServiceFactory {
  constructor(
    private readonly catalog: ServiceCatalog,
    private readonly jobs: JobEngine,
    private readonly audit: AuditTrail,
    private readonly quota: QuotaPolicy
  ) {}

  async request(input: ServiceRequest): Promise<ServiceJob> {
    const definition = this.catalog
      .list(input.tenantId)
      .find(item => item.key === input.serviceKey);
    if (!definition || definition.status !== "ENABLED") {
      await this.record(input, "DENIED", {
        reason: definition?.status ?? "UNKNOWN_SERVICE",
      });
      throw new ServiceRequestDeniedError("SERVICE_NOT_ENABLED");
    }
    if (!input.permissions.includes(definition.requiredPermission)) {
      await this.record(input, "DENIED", { reason: "MISSING_PERMISSION" });
      throw new ServiceRequestDeniedError("PERMISSION_DENIED");
    }
    try {
      await this.quota.assertWithinLimit(
        input.tenantId,
        input.estimatedCostMinor,
        input.currency
      );
    } catch (error) {
      await this.record(input, "DENIED", { reason: "QUOTA_EXCEEDED" });
      throw error;
    }
    const job = await this.jobs.create({
      id: input.requestId,
      tenantId: input.tenantId,
      userId: input.userId,
      serviceKey: input.serviceKey,
      idempotencyKey: input.idempotencyKey,
      maxAttempts: input.maxAttempts ?? 3,
      approvalRequired: input.approvalRequired,
    });
    await this.record(input, "ALLOWED", {
      jobId: job.id,
      status: job.status,
      estimatedCostMinor: input.estimatedCostMinor,
      currency: input.currency,
    });
    return job;
  }

  private async record(
    input: ServiceRequest,
    outcome: AuditEvent["outcome"],
    metadata: NonNullable<AuditEvent["metadata"]>
  ) {
    await this.audit.append({
      tenantId: input.tenantId,
      actorId: input.userId,
      action: "service.request",
      resourceType: "service",
      resourceId: input.serviceKey,
      outcome,
      metadata,
      occurredAt: new Date(),
    });
  }
}
