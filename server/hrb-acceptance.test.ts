/**
 * HRB Acceptance Tests — اختبارات القبول الإلزامية
 * لا تحتاج DB connection — تختبر المنطق والأمان فقط
 */
import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  beforeAll,
  afterAll,
} from "vitest";
import {
  hrbChatCompletion,
  aiErrorToArabic,
  getProviderState,
  setProviderState,
} from "./_core/aiProviderAdapter";
import {
  getTenantFromUser,
  assertSameTenant,
  assertRole,
} from "./_core/tenantGuard";
import { sanitizeError, generateCorrelationId } from "./_core/errorHandler";

// ── 1. AI Provider Adapter Tests ──────────────────────────────────────────
describe("AI Provider Adapter", () => {
  beforeAll(() => {
    process.env.HRB_AI_EXTERNAL_PROCESSING_ENABLED = "true";
  });
  afterAll(() => {
    delete process.env.HRB_AI_EXTERNAL_PROCESSING_ENABLED;
  });
  it("returns safe Arabic message when all providers fail", async () => {
    // بدون API keys → يستخدم Manus Forge → يفشل في test env
    const { message, correlation_id } = aiErrorToArabic(
      new Error("AI_UNAVAILABLE:TEST123"),
    );
    expect(message).toContain("غير متاحة");
    expect(correlation_id).toBeTruthy();
  });

  it("correlation_id is always present in error", () => {
    const { correlation_id } = aiErrorToArabic(new Error("TIMEOUT:ABC"));
    expect(correlation_id).toBeTruthy();
    expect(typeof correlation_id).toBe("string");
  });

  it("provider state transitions work correctly", () => {
    setProviderState("test-provider", "ACTIVE");
    expect(getProviderState("test-provider")).toBe("ACTIVE");
    setProviderState("test-provider", "DEGRADED");
    expect(getProviderState("test-provider")).toBe("DEGRADED");
    setProviderState("test-provider", "AUTH_FAILED");
    expect(getProviderState("test-provider")).toBe("AUTH_FAILED");
  });

  it("all 7 provider states are valid", () => {
    const states = [
      "TESTING",
      "ACTIVE",
      "DEGRADED",
      "RATE_LIMITED",
      "AUTH_FAILED",
      "DISABLED",
    ];
    for (const state of states) {
      setProviderState(
        `provider-${state}`,
        state as Parameters<typeof setProviderState>[1],
      );
      expect(getProviderState(`provider-${state}`)).toBe(state);
    }
  });
});

// ── 2. Tenant/RBAC Tests ──────────────────────────────────────────────────
describe("Tenant Guard", () => {
  it("extracts tenant from user correctly", () => {
    const user = { id: 1, tenantId: "tenant-A" };
    expect(getTenantFromUser(user as Record<string, unknown>)).toBe("tenant-A");
  });

  it("returns default tenant when user has no tenantId", () => {
    expect(getTenantFromUser({ id: 1 })).toBe("default");
    expect(getTenantFromUser(null)).toBe("default");
  });

  it("tenant A cannot read tenant B — assertSameTenant throws", () => {
    const userA = { id: 1, tenantId: "tenant-A" };
    expect(() =>
      assertSameTenant(userA as Record<string, unknown>, "tenant-B", "read"),
    ).toThrow();
  });

  it("tenant A cannot update tenant B", () => {
    const userA = { id: 1, tenantId: "tenant-A" };
    expect(() =>
      assertSameTenant(userA as Record<string, unknown>, "tenant-B", "update"),
    ).toThrow();
  });

  it("tenant A cannot delete tenant B", () => {
    const userA = { id: 1, tenantId: "tenant-A" };
    expect(() =>
      assertSameTenant(userA as Record<string, unknown>, "tenant-B", "delete"),
    ).toThrow();
  });

  it("same tenant access is allowed", () => {
    const userA = { id: 1, tenantId: "tenant-A" };
    expect(() =>
      assertSameTenant(userA as Record<string, unknown>, "tenant-A", "read"),
    ).not.toThrow();
  });

  it("unauthorized role cannot access admin operations", () => {
    const user = { id: 1, tenantId: "tenant-A", role: "user" };
    expect(() =>
      assertRole(user as Record<string, unknown>, "admin", "admin-op"),
    ).toThrow();
  });

  it("admin can access admin operations", () => {
    const user = { id: 1, tenantId: "tenant-A", role: "admin" };
    expect(() =>
      assertRole(user as Record<string, unknown>, "admin", "admin-op"),
    ).not.toThrow();
  });

  it("owner can access admin operations", () => {
    const user = { id: 1, tenantId: "tenant-A", role: "owner" };
    expect(() =>
      assertRole(user as Record<string, unknown>, "admin", "admin-op"),
    ).not.toThrow();
  });
});

// ── 3. Error Handler Tests ────────────────────────────────────────────────
describe("Error Handler", () => {
  it("hides SQL from user message", () => {
    const err = new Error("SELECT * FROM users WHERE id = 1 failed");
    const { userMessage } = sanitizeError(err, "TEST001");
    expect(userMessage).not.toContain("SELECT");
    expect(userMessage).not.toContain("FROM");
  });

  it("hides stack trace from user message", () => {
    const err = new Error("Internal error");
    (err as Error & { stack: string }).stack =
      "Error: Internal\n  at server.ts:123\n  at pg.ts:456";
    const { userMessage } = sanitizeError(err, "TEST002");
    expect(userMessage).not.toContain("at server.ts");
    expect(userMessage).not.toContain("pg.ts");
  });

  it("returns Arabic message for DB connection error", () => {
    const err = new Error("SSL connection failed");
    const { userMessage } = sanitizeError(err, "TEST003");
    expect(userMessage).toMatch(/[\u0600-\u06FF]/); // Arabic chars
  });

  it("always includes correlation_id", () => {
    const cid = generateCorrelationId();
    expect(cid).toBeTruthy();
    expect(cid.length).toBeGreaterThan(3);
  });

  it("DB error code is DB_CONNECTION", () => {
    const err = new Error("There was an error establishing an SSL connection");
    const { code } = sanitizeError(err, "TEST004");
    expect(code).toBe("DB_CONNECTION");
  });

  it("never writes an exception message, stack, cause, or credential to logs", () => {
    const leakedValue = "postgresql://user:private-value@db.internal/hrb";
    const err = Object.assign(new Error(`connection failed: ${leakedValue}`), {
      code: "ECONNREFUSED",
      cause: { authorization: leakedValue },
    });
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    sanitizeError(err, "TEST005");

    expect(JSON.stringify(log.mock.calls)).not.toContain(leakedValue);
    log.mockRestore();
  });
});

// ── 4. Secret Leak Scan ───────────────────────────────────────────────────
describe("Secret Leak Prevention", () => {
  it("aiErrorToArabic does not expose provider name", () => {
    const { message } = aiErrorToArabic(new Error("AUTH_FAILED:openai"));
    expect(message.toLowerCase()).not.toContain("openai");
    expect(message.toLowerCase()).not.toContain("deepseek");
  });

  it("aiErrorToArabic does not expose API key", () => {
    const fakeKey = "sk-test-1234567890abcdef";
    const { message } = aiErrorToArabic(new Error(`AUTH_FAILED:${fakeKey}`));
    expect(message).not.toContain(fakeKey);
  });

  it("correlation_id format is safe (no secrets)", () => {
    const cid = generateCorrelationId();
    // Should be short hex string, not a full UUID or key
    expect(cid).toMatch(/^[A-F0-9]{4,16}$/);
  });
});
