import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { finishPhone, phoneReady, startPhone } from "./phoneLogin";

const mock = vi.hoisted(() => ({
  execute: vi.fn(), send: vi.fn(), check: vi.fn(), configured: vi.fn(),
}));
vi.mock("../db", () => ({
  getDb: async () => {
    const db = { execute: mock.execute, transaction: async (f: (tx: unknown) => unknown) => f(db) };
    return db;
  },
}));
vi.mock("./phoneProvider", () => ({
  phoneProviderConfigured: mock.configured,
  sendPhoneChallenge: mock.send,
  verifyPhoneChallenge: mock.check,
  normalizeSaudiMobile: (n: unknown) => typeof n === "string" && /^\+9665\d{8}$/.test(n) ? n : null,
}));

const phone = "+966500000000";
const ip = "192.0.2.10";
const id = 804;
const active = { id, tenant_id: "test-tenant" };
const claim = { user_id: id };
const spent = { user_id: id, tenant_id: active.tenant_id };
const result = (...rows: object[]) => ({ rows });
async function finish(...args: Parameters<typeof finishPhone>) {
  const pending = finishPhone(...args);
  await vi.runAllTimersAsync();
  return pending;
}
const queue = (...rows: object[][]) => rows.forEach(batch => mock.execute.mockResolvedValueOnce(result(...batch)));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("HRB_ENCRYPTION_KEY", "ab".repeat(32));
  vi.stubEnv("PLATFORM_OWNER_USER_IDS", "");
  vi.stubEnv("PLATFORM_SUPPORT_USER_IDS", "");
  mock.configured.mockReturnValue(true);
  mock.send.mockResolvedValue(true);
  mock.check.mockResolvedValue(true);
  mock.execute.mockResolvedValue(result());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("verified phone login", () => {
  it("withholds production methods when the required Madar origin cannot match", async () => {
    vi.stubEnv("HRB_APP_SCOPE", "business");
    vi.stubEnv("NODE_ENV","production");
    vi.stubEnv("APP_URL","");
    for (const origin of ["", "http://hrb.it.com", "https://example.invalid", "invalid"]) {
      vi.stubEnv("PUBLIC_APP_URL",origin);
      expect(await phoneReady()).toBe(false);
    }
    expect(mock.execute).not.toHaveBeenCalled();
    vi.stubEnv("PUBLIC_APP_URL","https://hrb.it.com/");
    queue([{ready:true}]);
    expect(await phoneReady()).toBe(true);
  });
  it("fails closed without provisioning or schema", async () => {
    mock.configured.mockReturnValueOnce(false);
    expect(await phoneReady()).toBe(false);
    expect(mock.execute).not.toHaveBeenCalled();
    mock.execute.mockRejectedValueOnce(new Error("schema unavailable"));
    expect(await phoneReady()).toBe(false);
    expect(await phoneReady()).toBe(false);
    queue([{ ready: false }], [{ ready: true }]);
    expect(await phoneReady()).toBe(false);
    expect(await phoneReady()).toBe(true);
    vi.stubEnv("HRB_ENCRYPTION_KEY", "");
    expect(await phoneReady()).toBe(false);
  });

  it("checks the runtime role for each required operation without sending a code", async () => {
    queue([{ ready: null }]);
    expect(await phoneReady()).toBe(false);
    const statement = JSON.stringify(mock.execute.mock.calls);
    for (const privilege of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
      expect(statement).toContain("has_table_privilege('phone_login_challenges', '" + privilege + "')");
    }
    expect(statement).toContain("has_table_privilege('verified_phone_logins', 'INSERT')");
    expect(mock.send).not.toHaveBeenCalled();
  });

  it("returns an opaque ID even for unknown and throttled numbers", async () => {
    for (const denied of [[], [[active], [], [], [], [{ blocked: 1 }]]]) {
      queue(...denied);
      const pending = startPhone(phone, ip);
      await vi.runAllTimersAsync();
      expect(await pending).toMatch(/^[a-f0-9-]{36}$/);
    }
    expect(mock.send).not.toHaveBeenCalled();
  });

  it("reserves before sending and passes only keyed identifiers to storage", async () => {
    queue([active]);
    const pending = startPhone(phone, ip, id);
    await vi.runAllTimersAsync();
    const requestId = await pending;
    expect(mock.send).toHaveBeenCalledWith(phone, requestId);
    const parameters = JSON.stringify(mock.execute.mock.calls);
    expect(parameters).not.toContain(phone);
    expect(parameters).not.toContain(ip);
    expect(parameters).toContain(requestId);
  });

  it("rejects privileged and ambiguous identities before delivery", async () => {
    vi.stubEnv("PLATFORM_SUPPORT_USER_IDS", String(id));
    for (const users of [[active], [active, active]]) {
      queue(users);
      const pending = startPhone(phone, ip);
      await vi.runAllTimersAsync();
      await pending;
    }
    expect(mock.send).not.toHaveBeenCalled();
  });

  it("does not contact the provider for invalid input or an unclaimed request", async () => {
    expect(await finish(phone, "bad-id", "123456", ip)).toBeNull();
    expect(await finish(phone, randomUUID(), "bad-code", ip)).toBeNull();
    expect(await finish(phone, randomUUID(), "123456", ip, 0)).toBeNull();
    expect(mock.execute).not.toHaveBeenCalled();
    expect(await finish(phone, randomUUID(), "123456", ip)).toBeNull();
    expect(mock.check).not.toHaveBeenCalled();
  });

  it("requires a successful provider check and live, single-use claim", async () => {
    const challenge = randomUUID();
    queue([claim], [], [claim], [], [claim], [spent], [active], []);
    mock.check.mockResolvedValueOnce(false);
    const submit = () => finish(phone, challenge, "123456", ip);
    expect(await submit()).toBeNull(); // provider rejection
    expect(await submit()).toBeNull(); // challenge expired while checking
    expect(await submit()).toBe(id);
    expect(await submit()).toBeNull(); // already consumed
    expect(mock.check).toHaveBeenCalledTimes(3);
  });

  it("never swaps an identity or authorizes after a membership change", async () => {
    for (const next of [[], [{ ...active, id: id + 1 }], [{ ...active, tenant_id: "other" }]]) {
      queue([claim], [spent], next);
      expect(await finish(phone, randomUUID(), "123456", ip)).toBeNull();
    }
  });

  it("requires an uncontested insert when binding to the authenticated user", async () => {
    for (const bound of [false, true]) {
      queue([claim], [spent], [active], bound ? [claim] : []);
      expect(await finish(phone, randomUUID(), "123456", ip, id)).toBe(bound ? id : null);
    }
  });

  it("keeps the number and user unique without importing raw contact data", () => {
    const migration = readFileSync(new URL("../../drizzle/0074_verified_phone_login.sql", import.meta.url), "utf8");
    expect(migration).toContain("user_id integer PRIMARY KEY");
    expect(migration).toContain("phone_hash char(64) NOT NULL UNIQUE");
    expect(migration).toContain("attempts BETWEEN 0 AND 5");
    expect(migration).not.toMatch(/\b(?:INSERT INTO|customers|employees)\b/i);
  });
});
