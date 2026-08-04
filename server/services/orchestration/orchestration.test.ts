import { describe, expect, it, vi } from "vitest";
import { ProviderRegistry, type ProviderAdapter } from "./providerRegistry";
import { ServiceCatalog } from "./serviceCatalog";
import { AuditTrail, MemoryAuditRepository } from "./auditTrail";
import { JobEngine, MemoryJobRepository } from "./jobEngine";
import { ServiceFactory } from "./serviceFactory";

describe("ServiceCatalog", () => {
  it("isolates activation state by tenant and reports setup honestly", () => {
    const catalog = new ServiceCatalog();
    catalog.register({
      key: "ai.generate",
      name: { ar: "توليد", en: "Generate" },
      requiredPermission: "ai:use",
      providerKind: "ai",
      requiresSubscription: true,
    });
    catalog.configure({
      tenantId: "a",
      serviceKey: "ai.generate",
      enabled: true,
      forbidden: false,
      connectorReady: true,
      subscriptionReady: true,
      providerId: "openai",
    });
    expect(catalog.status("a", "ai.generate")).toBe("ENABLED");
    expect(catalog.status("b", "ai.generate")).toBe("NEEDS_SUBSCRIPTION");
  });

  it("gives forbidden precedence over enabled", () => {
    const catalog = new ServiceCatalog();
    catalog.register({
      key: "mail.send",
      name: { ar: "بريد", en: "Mail" },
      requiredPermission: "mail:send",
    });
    catalog.configure({
      tenantId: "a",
      serviceKey: "mail.send",
      enabled: true,
      forbidden: true,
      connectorReady: true,
      subscriptionReady: true,
    });
    expect(catalog.status("a", "mail.send")).toBe("FORBIDDEN");
  });
});

describe("ProviderRegistry", () => {
  it("falls back, records tenant usage, and deduplicates idempotently", async () => {
    const failed: ProviderAdapter<string, string> = {
      id: "first",
      kind: "translation",
      healthCheck: async () => true,
      execute: async () => {
        throw new Error("down");
      },
    };
    const execute = vi.fn(async () => ({
      value: "مرحبا",
      usage: { quantity: 1, unit: "character", costMinor: 2, currency: "SAR" },
    }));
    const fallback: ProviderAdapter<string, string> = {
      id: "second",
      kind: "translation",
      healthCheck: async () => true,
      execute,
    };
    const registry = new ProviderRegistry({
      timeoutMs: 100,
      maxAttempts: 1,
      failureThreshold: 1,
      cooldownMs: 1000,
    });
    registry.register(failed);
    registry.register(fallback);
    const request = {
      tenantId: "tenant-a",
      userId: "u1",
      jobId: "j1",
      idempotencyKey: "same",
      payload: "hello",
    };
    expect(
      (await registry.invoke("translation", request, ["first", "second"])).value
    ).toBe("مرحبا");
    await registry.invoke("translation", request, ["first", "second"]);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(registry.usage).toMatchObject([
      { tenantId: "tenant-a", providerId: "second", costMinor: 2 },
    ]);
  });

  it("enforces timeout even when an adapter ignores AbortSignal", async () => {
    const slow: ProviderAdapter<string, string> = {
      id: "slow",
      kind: "translation",
      healthCheck: async () => true,
      execute: async () => new Promise(() => undefined),
    };
    const registry = new ProviderRegistry({
      timeoutMs: 5,
      maxAttempts: 1,
      failureThreshold: 1,
      cooldownMs: 100,
    });
    registry.register(slow);
    await expect(
      registry.invoke(
        "translation",
        {
          tenantId: "a",
          userId: "u",
          jobId: "j",
          idempotencyKey: "k",
          payload: "x",
        },
        ["slow"]
      )
    ).rejects.toThrow("exceeded");
  });

  it("deduplicates concurrent invocations", async () => {
    const execute = vi.fn(async () => ({
      value: "ok",
      usage: { quantity: 1, unit: "request", costMinor: 0, currency: "SAR" },
    }));
    const adapter: ProviderAdapter<string, string> = {
      id: "one",
      kind: "translation",
      healthCheck: async () => true,
      execute,
    };
    const registry = new ProviderRegistry();
    registry.register(adapter);
    const request = {
      tenantId: "a",
      userId: "u",
      jobId: "j",
      idempotencyKey: "one",
      payload: "x",
    };
    await Promise.all([
      registry.invoke("translation", request, ["one"]),
      registry.invoke("translation", request, ["one"]),
    ]);
    expect(execute).toHaveBeenCalledTimes(1);
  });
});

describe("JobEngine", () => {
  it("isolates jobs, requires approval, and enforces transitions", async () => {
    const engine = new JobEngine(new MemoryJobRepository());
    const job = await engine.create({
      id: "j1",
      tenantId: "a",
      userId: "u",
      serviceKey: "mail.send",
      idempotencyKey: "k",
      maxAttempts: 2,
      approvalRequired: true,
    });
    expect(job.status).toBe("PENDING_APPROVAL");
    await expect(engine.transition("b", "j1", "QUEUED")).rejects.toThrow(
      "not found"
    );
    await engine.transition("a", "j1", "QUEUED");
    await engine.transition("a", "j1", "RUNNING");
    expect(
      (await engine.transition("a", "j1", "FAILED", "TIMEOUT")).errorCode
    ).toBe("TIMEOUT");
    expect((await engine.transition("a", "j1", "QUEUED")).status).toBe(
      "QUEUED"
    );
  });
});

describe("AuditTrail", () => {
  it("creates and verifies a tenant-scoped hash chain", async () => {
    const repository = new MemoryAuditRepository();
    const trail = new AuditTrail(repository);
    const base = {
      tenantId: "a",
      actorId: "u",
      resourceType: "job",
      resourceId: "j",
      outcome: "ALLOWED" as const,
      occurredAt: new Date("2026-08-03T00:00:00Z"),
    };
    await trail.append({ ...base, action: "job.create" });
    await trail.append({ ...base, action: "job.start" });
    expect(await trail.verify("a")).toBe(true);
    expect(await repository.list("b")).toEqual([]);
  });
});

describe("ServiceFactory", () => {
  it("enforces tenant activation, RBAC, approval, quota, and audit before queueing", async () => {
    const catalog = new ServiceCatalog();
    catalog.register({
      key: "mail.send",
      name: { ar: "بريد", en: "Mail" },
      requiredPermission: "mail:send",
    });
    catalog.configure({
      tenantId: "a",
      serviceKey: "mail.send",
      enabled: true,
      forbidden: false,
      connectorReady: true,
      subscriptionReady: true,
    });
    const auditRepository = new MemoryAuditRepository();
    const quota = { assertWithinLimit: vi.fn(async () => undefined) };
    const factory = new ServiceFactory(
      catalog,
      new JobEngine(new MemoryJobRepository()),
      new AuditTrail(auditRepository),
      quota
    );
    const base = {
      requestId: "j1",
      tenantId: "a",
      userId: "u",
      serviceKey: "mail.send",
      idempotencyKey: "k",
      estimatedCostMinor: 10,
      currency: "SAR",
      approvalRequired: true,
    };
    await expect(
      factory.request({ ...base, permissions: [] })
    ).rejects.toMatchObject({ code: "PERMISSION_DENIED" });
    const job = await factory.request({ ...base, permissions: ["mail:send"] });
    expect(job.status).toBe("PENDING_APPROVAL");
    expect(quota.assertWithinLimit).toHaveBeenCalledWith("a", 10, "SAR");
    expect((await auditRepository.list("a")).map(item => item.outcome)).toEqual(
      ["DENIED", "ALLOWED"]
    );
  });
});
