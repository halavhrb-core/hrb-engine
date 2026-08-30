import { describe, expect, it } from "vitest";
import {
  calculateEarnedPoints,
  checkActionConsumability,
  compileTaskBlueprint,
  hashActionSecret,
  issueOpaqueAction,
  normalizeActionTarget,
  resolveVipTier,
} from "./dynamicCapabilityKernel";

describe("dynamic capability kernel", () => {
  it("issues an opaque canonical action URL without leaking tenant or target", () => {
    const issued = issueOpaqueAction({
      tenantId: "tenant-alpha",
      purpose: "TASK",
      target: "/tasks?focus=approval-42",
      ttlSeconds: 600,
      now: new Date("2026-08-31T00:00:00.000Z"),
    });

    expect(issued.token).toMatch(/^act_[A-Za-z0-9_-]{40,}$/);
    expect(issued.code).toMatch(/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{10}$/);
    expect(issued.href).toBe(`https://hrb.it.com/a/${issued.token}`);
    expect(issued.qrPayload).toBe(issued.href);
    expect(issued.href).not.toContain("tenant-alpha");
    expect(issued.href).not.toContain("approval-42");
    expect(issued.record.tokenHash).toHaveLength(64);
    expect(issued.record.codeHash).toHaveLength(64);
    expect(issued.record.tokenHash).toBe(hashActionSecret(issued.token));
    expect(issued.record.maxUses).toBe(1);
  });

  it("rejects external, protocol-relative, backslash and control-character targets", () => {
    expect(() => normalizeActionTarget("https://evil.example/path")).toThrow("ACTION_TARGET_MUST_BE_INTERNAL");
    expect(() => normalizeActionTarget("//evil.example/path")).toThrow("ACTION_TARGET_MUST_BE_INTERNAL");
    expect(() => normalizeActionTarget("/safe\\evil")).toThrow("ACTION_TARGET_MUST_BE_INTERNAL");
    expect(() => normalizeActionTarget("/safe\nnext")).toThrow("ACTION_TARGET_MUST_BE_INTERNAL");
  });

  it("enforces short-lived single-use login and device handoff tokens", () => {
    expect(() => issueOpaqueAction({
      tenantId: "tenant-alpha",
      purpose: "LOGIN_HANDOFF",
      target: "/command",
      ttlSeconds: 601,
    })).toThrow("ACTION_TTL_INVALID");

    expect(() => issueOpaqueAction({
      tenantId: "tenant-alpha",
      purpose: "DEVICE_PAIR",
      target: "/command",
      ttlSeconds: 300,
      maxUses: 2,
    })).toThrow("ACTION_PURPOSE_REQUIRES_SINGLE_USE");
  });

  it("fails closed after revocation, expiry or use exhaustion", () => {
    const issued = issueOpaqueAction({
      tenantId: "tenant-alpha",
      purpose: "DOCUMENT",
      target: "/documents",
      ttlSeconds: 3600,
      now: new Date("2026-08-31T00:00:00.000Z"),
    });

    expect(checkActionConsumability(issued.record, new Date("2026-08-31T00:30:00.000Z"))).toEqual({ allowed: true });
    expect(checkActionConsumability({ ...issued.record, revokedAt: "2026-08-31T00:10:00.000Z" })).toEqual({ allowed: false, reason: "REVOKED" });
    expect(checkActionConsumability(issued.record, new Date("2026-08-31T01:00:00.000Z"))).toEqual({ allowed: false, reason: "EXPIRED" });
    expect(checkActionConsumability({ ...issued.record, usageCount: 1 })).toEqual({ allowed: false, reason: "USE_LIMIT_REACHED" });
  });

  it("compiles deterministic tenant-local automation tasks", () => {
    const first = compileTaskBlueprint({
      tenantId: "tenant-alpha",
      event: "LOW_STOCK",
      entityRef: "sku-100",
      now: new Date("2026-08-31T00:00:00.000Z"),
    });
    const replay = compileTaskBlueprint({
      tenantId: "tenant-alpha",
      event: "LOW_STOCK",
      entityRef: "sku-100",
      now: new Date("2026-08-31T00:20:00.000Z"),
    });
    const otherTenant = compileTaskBlueprint({
      tenantId: "tenant-beta",
      event: "LOW_STOCK",
      entityRef: "sku-100",
      now: new Date("2026-08-31T00:00:00.000Z"),
    });

    expect(first.dedupeKey).toBe(replay.dedupeKey);
    expect(first.dedupeKey).not.toBe(otherTenant.dedupeKey);
    expect(first.priority).toBe("HIGH");
    expect(first.actionTarget).toBe("/retail/operations");
    expect(first.dueAt).toBe("2026-08-31T01:00:00.000Z");
  });

  it("uses integer minor units for deterministic loyalty points and VIP tiers", () => {
    expect(calculateEarnedPoints({ eligibleAmountMinor: 12_345, minorUnitsPerPoint: 100 })).toBe(123);
    expect(calculateEarnedPoints({ eligibleAmountMinor: 12_345, minorUnitsPerPoint: 100, multiplierBps: 15_000 })).toBe(184);
    expect(calculateEarnedPoints({ eligibleAmountMinor: 99_999, minorUnitsPerPoint: 100, maxPoints: 500 })).toBe(500);
    expect(resolveVipTier(0)).toBe("STANDARD");
    expect(resolveVipTier(1_000)).toBe("SILVER");
    expect(resolveVipTier(5_000)).toBe("GOLD");
    expect(resolveVipTier(15_000)).toBe("VIP");
  });
});
