import { TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "../_core/context";
import { router } from "../_core/trpc";
import { hasScopeAccess, scopeBinding, scopeSessionRouter } from "./scopeSession";

const { execute, access, admit, env } = vi.hoisted(() => ({
  execute: vi.fn<(query: SQL) => Promise<{ rows: object[] }>>(),
  access: vi.fn(),
  admit: vi.fn(),
  env: { cookieSecret: "" },
}));
vi.mock("../db", () => ({ getDb: async () => ({ execute }) }));
vi.mock("../auth/enterpriseAccess", () => ({ assertEnterpriseAccess: access }));
vi.mock("../_core/env", () => ({ ENV: env }));
vi.mock("../_core/legalDataAdmission", () => ({
  assertLegalDataAdmission: admit, LEGAL_DATA_GATE_NAME_AR: "gate",
}));

const actor = {
  id: 7, openId: "account-a", role: "user", status: "active",
  tenantId: "tenant-a", tenantRole: "member", email: "private@example.invalid",
} as NonNullable<TrpcContext["user"]>;
function context(scope = "farm", user: TrpcContext["user"] = actor, host = "hrb.it.com") {
  return {
    req: { headers: { host, origin: "https://" + scope + ".hrb.it.com" } },
    res: { setHeader: vi.fn() }, user,
  } as unknown as TrpcContext;
}
const caller = (ctx = context()) => scopeSessionRouter.createCaller(ctx);
const statement = () => new PgDialect().sqlToQuery(execute.mock.calls[0][0]);

describe("scopeSession.current", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    env.cookieSecret = "test-only".repeat(5);
    access.mockResolvedValue({ tenantId: actor.tenantId });
    execute.mockResolvedValue({ rows: [{ granted: 1, email: actor.email }] });
  });

  it.each([
    ["farm", "agriculture", "agriculture"],
    ["office", "office_services", "crm"],
    ["ledger", "accounting", "accounting"],
    ["house", "monitoring", "monitoring"],
  ])("checks only the existing %s module and role", async (scope, module, permission) => {
    const ctx = context(scope);
    const response = await caller(ctx).current();
    expect(response).toEqual({ signedIn: true, allowed: true, scope, binding: expect.stringMatching(/^[a-f0-9]{64}$/) });
    expect(ctx.res.setHeader).toHaveBeenCalledWith("Cache-Control", "private, no-store");
    expect(access).toHaveBeenCalledWith(actor, module, permission);
    expect(admit).not.toHaveBeenCalled();
    const { sql, params } = statement();
    expect(sql).toContain("t.id = s.tenant_id AND t.is_active = TRUE");
    expect(sql).toContain("m.tenant_id = s.tenant_id");
    expect(sql).toContain("u.openid = m.user_open_id");
    expect(sql).toContain("u.tenant_id = m.tenant_id OR u.tenant_id = 'default'");
    expect(sql).toContain("m.status = 'active'");
    expect(sql).toContain("u.status = 'active'");
    expect(sql).toContain("s.suspended_at IS NULL");
    expect(sql).toContain("s.trial_end > NOW()");
    expect(sql).toContain("s.trial_start <= NOW()");
    expect(params).toEqual([actor.openId, actor.tenantRole, actor.id, actor.role, actor.tenantId]);
    expect(sql).not.toMatch(/INSERT|DELETE|UPDATE|voice_enabled/i);
  });

  it("checks voice admission and entitlement without granting access to recordings", async () => {
    const session = await caller(context("sawti")).current();
    expect(session.allowed).toBe(true);
    expect(admit).toHaveBeenCalledWith(actor.tenantId);
    expect(access).not.toHaveBeenCalled();
    expect(statement().sql).toContain("a.tenant_id = s.tenant_id");
    expect(statement().sql).toContain("a.revoked_at IS NULL AND a.voice_enabled = TRUE");
    expect(statement().sql).not.toContain("voice_recordings");
    admit.mockRejectedValueOnce(new TRPCError({ code: "PRECONDITION_FAILED" }));
    expect(await caller(context("sawti")).current()).toMatchObject({ allowed: false, binding: null });
  });

  it("blocks unauthorized and foreign requests before data access", async () => {
    await expect(caller(context("farm", null)).current()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(caller(context("farm", { ...actor, tenantId: "default" })).current())
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    for (const ctx of [context("other"), context("office", actor, "farm.hrb.it.com")]) {
      await expect(caller(ctx).current()).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    await expect(caller().current({ scope: "sawti", tenantId: "tenant-b" } as never))
      .rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(access).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it("denies inactive, ambiguous or unverified memberships, including administrators", async () => {
    for (const user of [
      { ...actor, status: "suspended" as const }, { ...actor, tenantRole: undefined, role: "admin" as const },
      { ...actor, openId: "" }, { ...actor, id: 0 },
    ]) expect(await caller(context("ledger", user)).current()).toMatchObject({ allowed: false, binding: null });
    expect(await hasScopeAccess("house", actor, "tenant-b")).toBe(false);
    access.mockResolvedValueOnce({ tenantId: "tenant-b" });
    expect(await caller().current()).toMatchObject({ allowed: false, binding: null });
    access.mockRejectedValueOnce(new TRPCError({ code: "FORBIDDEN" }));
    expect(await caller().current()).toMatchObject({ allowed: false, binding: null });
    expect(execute).not.toHaveBeenCalled();
    for (const rows of [[], [{ granted: 0 }], [{ granted: 1 }, { granted: 1 }]]) {
      execute.mockResolvedValueOnce({ rows });
      expect(await caller().current()).toMatchObject({ allowed: false, binding: null });
    }
  });

  it("keeps the binding scoped and never substitutes missing credentials or stale grants", async () => {
    const tag = scopeBinding("farm", actor, actor.tenantId);
    expect((await caller().current()).binding).toBe(tag);
    expect(scopeBinding("house", actor, actor.tenantId)).not.toBe(tag);
    expect(scopeBinding("farm", actor, "tenant-b")).not.toBe(tag);
    expect(scopeBinding("farm", { ...actor, openId: "account-b" }, actor.tenantId)).not.toBe(tag);
    expect(scopeBinding("farm", { ...actor, id: 8 }, actor.tenantId)).not.toBe(tag);
    env.cookieSecret = "different".repeat(5);
    expect((await caller().current()).binding).not.toBe(tag);
    env.cookieSecret = "";
    await expect(caller().current()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    access.mockRejectedValueOnce(new TRPCError({ code: "SERVICE_UNAVAILABLE" }));
    await expect(caller().current()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("serializes only the status and opaque marker on the bare tRPC GET", async () => {
    const ctx = context();
    const response = await fetchRequestHandler({
      router: router({ scopeSession: scopeSessionRouter }),
      endpoint: "/api/trpc",
      req: new Request("https://hrb.it.com/api/trpc/scopeSession.current"),
      createContext: () => ctx,
    });
    expect(response.status).toBe(200);
    const body = await response.text();
    for (const value of [actor.tenantId, actor.openId, actor.email!, env.cookieSecret]) {
      expect(body).not.toContain(value);
    }
    expect(JSON.parse(body).result.data.json).toEqual({
      scope: "farm", allowed: true, signedIn: true, binding: scopeBinding("farm", actor, actor.tenantId),
    });
  });
});
