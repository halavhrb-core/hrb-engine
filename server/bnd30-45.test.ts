import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

// Mock admin context
function makeAdminCtx(): TrpcContext {
  return {
    user: {
      id: 1,
      openId: "test-admin",
      email: "ferad@halavhrb.com",
      name: "Admin",
      loginMethod: "manus",
      role: "admin",
      tenantId: "burg-logistics",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    },
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: () => {} } as unknown as TrpcContext["res"],
  };
}

// Mock non-admin context
function makeUserCtx(): TrpcContext {
  return {
    user: {
      id: 2,
      openId: "test-user",
      email: "user@test.com",
      name: "User",
      loginMethod: "manus",
      role: "user",
      tenantId: "burg-logistics",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    },
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: () => {} } as unknown as TrpcContext["res"],
  };
}

// Null context (unauthenticated)
function makeNullCtx(): TrpcContext {
  return {
    user: null,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: () => {} } as unknown as TrpcContext["res"],
  };
}

describe("BND-30→45: Owner/Admin Procedures", () => {

  // BND-30: Context Map
  it("BND-30: contextMap.get returns contexts and bridges for admin", async () => {
    const caller = appRouter.createCaller(makeAdminCtx());
    const result = await caller.contextMap.get();
    expect(result).toHaveProperty("contexts");
    expect(result).toHaveProperty("bridges");
    expect(Array.isArray(result.contexts)).toBe(true);
    expect(result.contexts.length).toBeGreaterThan(0);
    expect(result.contexts[0]).toHaveProperty("id");
    expect(result.contexts[0]).toHaveProperty("tables");
  });

  it("BND-30: contextMap.get FORBIDDEN for non-admin", async () => {
    const caller = appRouter.createCaller(makeUserCtx());
    await expect(caller.contextMap.get()).rejects.toThrow("Admin access required");
  });

  it("BND-30: contextMap.get UNAUTHORIZED for null user", async () => {
    const caller = appRouter.createCaller(makeNullCtx());
    await expect(caller.contextMap.get()).rejects.toThrow();
  });

  // BND-32: Contracts
  it("BND-32: contracts.list returns contracts array for admin", async () => {
    const caller = appRouter.createCaller(makeAdminCtx());
    const result = await caller.contracts.list();
    expect(result).toHaveProperty("contracts");
    expect(result).toHaveProperty("total");
    expect(result).toHaveProperty("active");
    expect(result).toHaveProperty("broken");
    expect(Array.isArray(result.contracts)).toBe(true);
  });

  it("BND-32: contracts.create persists to DB", async () => {
    const caller = appRouter.createCaller(makeAdminCtx());
    const result = await caller.contracts.create({
      contractId: `TEST-CONTRACT-${Date.now()}`,
      provider: "test-provider",
      consumer: "test-consumer",
      version: "1.0.0",
      status: "DRAFT",
    });
    expect(result.success).toBe(true);
  });

  it("BND-32: contracts.list FORBIDDEN for non-admin", async () => {
    const caller = appRouter.createCaller(makeUserCtx());
    await expect(caller.contracts.list()).rejects.toThrow("Admin access required");
  });

  // BND-35: Sensitive Data Audit
  it("BND-35: sensitiveData.list returns audit records for admin", async () => {
    const caller = appRouter.createCaller(makeAdminCtx());
    const result = await caller.sensitiveData.list();
    expect(result).toHaveProperty("records");
    expect(result).toHaveProperty("total");
    expect(result).toHaveProperty("byClassification");
    expect(Array.isArray(result.records)).toBe(true);
  });

  it("BND-35: sensitiveData.log persists audit entry", async () => {
    const caller = appRouter.createCaller(makeAdminCtx());
    const result = await caller.sensitiveData.log({
      fieldPath: "customers.nationalId",
      classification: "PII",
      accessType: "READ",
      purpose: "Test audit log",
      ipAddress: "127.0.0.1",
    });
    expect(result.success).toBe(true);
  });

  it("BND-35: sensitiveData.list FORBIDDEN for non-admin", async () => {
    const caller = appRouter.createCaller(makeUserCtx());
    await expect(caller.sensitiveData.list()).rejects.toThrow("Admin access required");
  });

  // BND-36: DLQ
  it("BND-36: dlq.list returns queue messages for admin", async () => {
    const caller = appRouter.createCaller(makeAdminCtx());
    const result = await caller.dlq.list();
    expect(result).toHaveProperty("messages");
    expect(result).toHaveProperty("total");
    expect(result).toHaveProperty("pending");
    expect(result).toHaveProperty("resolved");
    expect(Array.isArray(result.messages)).toBe(true);
  });

  it("BND-36: dlq.seed creates test messages", async () => {
    const caller = appRouter.createCaller(makeAdminCtx());
    const result = await caller.dlq.seed();
    expect(result.success).toBe(true);
    expect(result.seeded).toBe(5);
  });

  it("BND-36: dlq.list FORBIDDEN for non-admin", async () => {
    const caller = appRouter.createCaller(makeUserCtx());
    await expect(caller.dlq.list()).rejects.toThrow("Admin access required");
  });

  // BND-37: ILM
  it("BND-37: ilm.list returns lifecycle events for admin", async () => {
    const caller = appRouter.createCaller(makeAdminCtx());
    const result = await caller.ilm.list();
    expect(result).toHaveProperty("events");
    expect(result).toHaveProperty("summary");
    expect(result.summary).toHaveProperty("total");
    expect(Array.isArray(result.events)).toBe(true);
  });

  it("BND-37: ilm.create persists lifecycle event", async () => {
    const caller = appRouter.createCaller(makeAdminCtx());
    const result = await caller.ilm.create({
      eventType: "SHIPMENT_ARCHIVED",
      entityType: "shipment",
      entityId: `TEST-${Date.now()}`,
      fromState: "delivered",
      toState: "archived",
      retentionDays: 2555,
    });
    expect(result.success).toBe(true);
  });

  it("BND-37: ilm.list FORBIDDEN for non-admin", async () => {
    const caller = appRouter.createCaller(makeUserCtx());
    await expect(caller.ilm.list()).rejects.toThrow("Admin access required");
  });

  // BND-38-41: Reliability
  it("BND-38-41: reliability.status returns real metrics for admin", async () => {
    const caller = appRouter.createCaller(makeAdminCtx());
    const result = await caller.reliability.status();
    expect(result).toHaveProperty("dst");
    expect(result).toHaveProperty("tla");
    expect(result).toHaveProperty("propertyTests");
    expect(result).toHaveProperty("chaos");
    expect(result.dst).toHaveProperty("status");
    expect(result.tla).toHaveProperty("violations");
    expect(result.chaos).toHaveProperty("ilmEvents");
    expect(typeof result.chaos.ilmEvents).toBe("number");
  });

  it("BND-38-41: reliability.status FORBIDDEN for non-admin", async () => {
    const caller = appRouter.createCaller(makeUserCtx());
    await expect(caller.reliability.status()).rejects.toThrow("Admin access required");
  });

  // BND-42-45: Security
  it("BND-42-45: security.status returns real security metrics for admin", async () => {
    const caller = appRouter.createCaller(makeAdminCtx());
    const result = await caller.security.status();
    expect(result).toHaveProperty("ebpf");
    expect(result).toHaveProperty("tee");
    expect(result).toHaveProperty("attestation");
    expect(result).toHaveProperty("pqc");
    expect(result).toHaveProperty("recentAudit");
    expect(result).toHaveProperty("summary");
    expect(Array.isArray(result.recentAudit)).toBe(true);
    expect(result.summary).toHaveProperty("totalAuditEvents");
  });

  it("BND-42-45: security.status FORBIDDEN for non-admin", async () => {
    const caller = appRouter.createCaller(makeUserCtx());
    await expect(caller.security.status()).rejects.toThrow("Admin access required");
  });

  // Cross-cutting: RBAC enforcement
  it("RBAC: all protected procedures reject null user", async () => {
    const caller = appRouter.createCaller(makeNullCtx());
    await expect(caller.ilm.list()).rejects.toThrow();
    await expect(caller.dlq.list()).rejects.toThrow();
    await expect(caller.contracts.list()).rejects.toThrow();
    await expect(caller.sensitiveData.list()).rejects.toThrow();
  });
});
