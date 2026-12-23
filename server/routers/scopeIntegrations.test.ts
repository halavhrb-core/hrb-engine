import { TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { integrationGrant } from "../_core/integrationGrant";
import { apps, summaryPath, type AppScope } from "../../shared/app-scopes.mjs";
import { appScopeBoundary } from "../_core/appScope";
import type { TrpcContext } from "../_core/context";
import { router } from "../_core/trpc";
import { scopeIntegrationsRouter } from "./scopeIntegrations";

const { execute, admit, access, authorized } = vi.hoisted(() => ({
  execute: vi.fn<(sql: SQL) => Promise<{ rows: object[] }>>(),
  admit: vi.fn(),
  access: vi.fn(),
  authorized: vi.fn(),
}));

vi.mock("./scopeSession", () => ({ hasScopeAccess: authorized, scopeBinding: () => "b".repeat(64) }));
vi.mock("../db", () => ({ getDb: async () => ({ execute }) }));
vi.mock("../_core/legalDataAdmission", () => ({
  assertLegalDataAdmission: admit,
  CONSENT_POLICY_VERSION: "test-policy",
  LEGAL_DATA_GATE_NAME_AR: "gate",
}));
vi.mock("../auth/enterpriseAccess", () => ({ assertEnterpriseAccess: access }));

const tenantId = "farm-owner";
const user = { tenantId, id: 27, openId: "owner-27", role: "user", status: "active", tenantRole: "member" };
const modules = ["integrations", "agriculture", "accounting", "monitoring"];
const allowed = { tenantId, enabledModules: modules, permissions: modules };

function caller(domain: string, actor: typeof user | null = user) {
  return scopeIntegrationsRouter.createCaller({
    req: { headers: { host: "hrb.it.com", origin: "https://" + domain }, method: "GET" },
    res: { setHeader: vi.fn() },
    user: actor,
  } as unknown as TrpcContext);
}

function statement() {
  const { sql, params } = new PgDialect().sqlToQuery(execute.mock.calls[0][0]);
  return { text: sql.replace(/\s+/g, " "), params };
}

describe("scopeIntegrations.summary", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    access.mockResolvedValue(allowed);
    authorized.mockResolvedValue(true);
    execute.mockResolvedValue({ rows: [{ metric_key: "activeFields", n: 3, private: "never expose raw columns" }] });
  });

  it.each([
    ["farm", "ledger", "postedEntries"],
    ["ledger", "farm", "activeFields"],
    ["house", "sawti", "completedTranscriptions"],
    ["sawti", "house", "homeAudioSources"],
  ] as const)("authorizes only the requested direction into %s", async (target, source, key) => {
    execute.mockResolvedValueOnce({ rows: [{ metric_key: key, n: 3, private: "never expose raw columns" }] });
    expect(await caller(target + ".hrb.it.com").summary()).toEqual({ binding: "b".repeat(64), metrics: [{ key, count: 3 }] });
    expect(admit).toHaveBeenCalledWith(tenantId);
    expect(access).toHaveBeenCalledWith(user, "integrations", "integrations");
    expect(execute).toHaveBeenCalledTimes(1);
    const { text, params } = statement();
    const prefix = "integration." + source + "." + target;
    expect(params).toContain(tenantId);
    expect(params).toContain(user.openId);
    expect(params.filter(value => String(value).startsWith("integration."))).toEqual([
      prefix + ".export", prefix + ".import",
    ]);
    expect(text).toContain("outbound.tenant_id = s.tenant_id");
    expect(text).toContain("inbound.tenant_id = s.tenant_id");
    expect(text.match(/status = 'ENABLED'/g)).toHaveLength(2);
    expect(text).toContain("m.status = 'active'");
    expect(text).toContain("s.suspended_at IS NULL");
    expect(text).toContain("s.trial_end > NOW()");
    expect(text).not.toMatch(/\b(INSERT|UPDATE|DELETE|SELECT \*)\b/i);
    if (target === "farm") {
      expect(text).toContain("j.tenant_id = s.tenant_id");
      expect(text).toContain("f.tenant_id = j.tenant_id AND j.reference = 'farm:' || f.id::text");
      expect(text).toContain("j.status = 'posted'");
      expect(text).toContain("j.approved_at IS NOT NULL");
    } else if (target === "ledger") {
      expect(text).toContain("f.tenant_id = s.tenant_id AND f.is_active = TRUE");
      expect(text).not.toContain("journal_entries");
    } else {
      expect(text).toContain("s.voice_enabled = TRUE");
      expect(text).toContain("v.tenant_id = s.tenant_id AND v.user_id");
      expect(text).toContain("o.tenant_id = v.tenant_id");
      expect(text).toContain("m.tenant_id = o.tenant_id");
      expect(text).toContain("m.entity_type = 'house' AND m.entity_id = v.id::text AND m.purpose = 'sawti'");
      expect(text).toContain("c.created_at DESC, c.id DESC LIMIT 1");
      expect(params).toContain(user.id);
      expect(params).toContain("voice_recording");
      expect(params).toContain("test-policy");
      if (target === "house") {
        expect(params).toContain("voice_external_processing");
        expect(text).toContain("v.status = 'completed'");
      } else expect(text).toContain("v.status = 'uploaded'");
    }
  });

  const expanded = {
    ...allowed,
    enabledModules: [...modules, "office_services", "ai_services", "logistics"],
    permissions: [...modules, "crm", "ai_services", "ai_services_prepare", "fleet"],
  };

  it("limits office marketing to the requesting user's ready preparation records", async () => {
    access.mockResolvedValueOnce(expanded);
    execute.mockResolvedValueOnce({ rows: [
      { metric_key: "readyCampaigns", n: 2, result_snapshot: "private" },
      { metric_key: "openShipmentInvoices", n: 3 },
    ] });
    expect(await caller("office.hrb.it.com").summary()).toEqual({
      binding: "b".repeat(64), metrics: [{ key: "readyCampaigns", count: 2 }],
    });
    const { text, params } = statement();
    expect(params).toContain("integration.business.office.export");
    expect(params).toContain("integration.business.office.import");
    expect(params).toContain(user.id);
    expect(text).toContain("x.tenant_id = s.tenant_id AND x.requested_by =");
    expect(text).toContain("x.action_mode = 'PREPARE' AND x.status = 'READY'");
    expect(text).toContain("x.service_id IN ('marketing-campaign', 'email-campaign')");
    expect(text).toContain("x.approval_required = FALSE");
    expect(text).not.toMatch(/snapshot|invoices|journal_entries|farm_fields/);
  });

  it.each(["crm", "ai_services", "ai_services_prepare"])("denies office without %s", async missing => {
    access.mockResolvedValueOnce({ ...expanded, permissions: expanded.permissions.filter(p => p !== missing) });
    expect(await caller("office.hrb.it.com").summary()).toEqual({ metrics: [] });
    expect(execute).not.toHaveBeenCalled();
  });

  it("unions only authorized directions in one snapshot with stable ordering", async () => {
    access.mockResolvedValueOnce(expanded);
    execute.mockResolvedValueOnce({ rows: [
      { metric_key: "openShipmentInvoices", n: 8, amount: "never returned" },
      { metric_key: "activeFields", n: 3 }, { metric_key: "unknown", n: 100 },
    ] });
    expect(await caller("ledger.hrb.it.com").summary()).toEqual({
      binding: "b".repeat(64), metrics: [{ key: "activeFields", count: 3 }, { key: "openShipmentInvoices", count: 8 }],
    });
    expect(execute).toHaveBeenCalledTimes(1);
    const { text, params } = statement();
    expect(text).toContain("UNION ALL");
    expect(text).toContain("sh.tenant_id = i.tenant_id AND sh.id = i.shipmentid");
    expect(text).toContain("i.status IN ('sent', 'overdue')");
    expect(text).toContain("i.paidat IS NULL AND sh.status IN ('invoiced', 'closed')");
    expect(text).not.toMatch(/invoicenumber|amount|customerid/);
    expect(params.filter(x => String(x).startsWith("integration."))).toEqual([
      "integration.farm.ledger.export", "integration.farm.ledger.import",
      "integration.business.ledger.export", "integration.business.ledger.import",
    ]);
  });

  it("keeps collections independent of agriculture without interpreting module names as permissions", async () => {
    access.mockResolvedValueOnce({ ...expanded, permissions: ["accounting", "fleet", "integrations"] });
    execute.mockResolvedValueOnce({ rows: [{ metric_key: "openShipmentInvoices", n: 4 }] });
    expect((await caller("ledger.hrb.it.com").summary()).metrics).toEqual([{ key: "openShipmentInvoices", count: 4 }]);
    expect(statement().text).not.toContain("farm_fields");
    access.mockResolvedValueOnce({ ...expanded, permissions: ["accounting", "logistics", "integrations"] });
    expect(await caller("ledger.hrb.it.com").summary()).toEqual({ metrics: [] });
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it("never maps duplicate rows or unknown keys into a count", async () => {
    execute.mockResolvedValueOnce({ rows: [
      { metric_key: "activeFields", n: 1 }, { metric_key: "activeFields", n: 3 },
    ] });
    expect(await caller("ledger.hrb.it.com").summary()).toEqual({ metrics: [] });
  });

  it.each(["office.hrb.it.com", "hrb.it.com", "farm.hrb.it.com.invalid"])(
    "does not exchange data for %s", async domain => {
      expect(await caller(domain).summary()).toEqual({ metrics: [] });
      expect(execute).not.toHaveBeenCalled();
    },
  );

  it("rejects unauthenticated users, default tenants, denied admission and forged input", async () => {
    const host = "ledger.hrb.it.com";
    await expect(caller(host, null).summary()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(caller(host, { ...user, tenantId: "default" }).summary())
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    admit.mockRejectedValueOnce(new TRPCError({ code: "PRECONDITION_FAILED" }));
    await expect(caller(host).summary()).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expect(caller(host).summary({ tenantId: "other", source: "house" } as never))
      .rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(execute).not.toHaveBeenCalled();
  });

  it("blocks partial module access, missing permissions and tenant mismatch", async () => {
    for (const partial of [
      { enabledModules: ["integrations", "accounting"] },
      { permissions: ["integrations", "agriculture"] },
      { tenantId: "other" },
    ]) {
      access.mockResolvedValueOnce({ ...allowed, ...partial });
      expect(await caller("farm.hrb.it.com").summary()).toEqual({ metrics: [] });
    }
    expect(execute).not.toHaveBeenCalled();
  });

  it("accepts only the bare GET and serializes the scoped metric through tRPC", async () => {
    const req = {
      headers: { host: "hrb.it.com", origin: "https://ledger.hrb.it.com" },
      method: "GET", originalUrl: summaryPath,
    };
    const res = { setHeader: vi.fn(), vary: vi.fn(), status: vi.fn().mockReturnThis(), end: vi.fn() };
    const next = vi.fn();
    for (const suffix of ["?batch=1", ",accounting.list?batch=1", "?input=%7B%7D", "/"]) {
      appScopeBoundary(
        { ...req, originalUrl: summaryPath + suffix } as TrpcContext["req"],
        res as unknown as TrpcContext["res"], next,
      );
      expect(res.status).toHaveBeenLastCalledWith(403);
      expect(next).not.toHaveBeenCalled();
    }
    const ctx = { req, res, user } as unknown as TrpcContext;
    appScopeBoundary(ctx.req, ctx.res, next);
    expect(next).toHaveBeenCalledOnce();
    expect(res.setHeader).toHaveBeenCalledWith("Access-Control-Allow-Origin", req.headers.origin);
    expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "private, no-store");
    const response = await fetchRequestHandler({
      router: router({ scopeIntegrations: scopeIntegrationsRouter }),
      endpoint: "/api/trpc",
      req: new Request("https://hrb.it.com" + summaryPath, { headers: req.headers }),
      createContext: () => ctx,
    });
    expect(response.status).toBe(200);
    expect((await response.json()).result.data.json).toEqual({
      binding: "b".repeat(64), metrics: [{ key: "activeFields", count: 3 }],
    });
  });

  it("rejects a stale UI after the current app entitlement is revoked", async () => {
    authorized.mockResolvedValueOnce(false);
    expect(await caller("farm.hrb.it.com").summary()).toEqual({ metrics: [] });
    expect(authorized).toHaveBeenCalledWith("farm", user, tenantId);
    expect(execute).not.toHaveBeenCalled();
  });

  it("never substitutes a false zero or reuses a previous grant", async () => {
    const client = caller("house.hrb.it.com");
    execute.mockResolvedValueOnce({ rows: [{ metric_key: "completedTranscriptions", n: 1 }] });
    expect((await client.summary()).metrics).toHaveLength(1);
    for (const rows of [[], [{ n: 0 }], [{ n: -1 }], [{ n: "9" }]]) {
      execute.mockResolvedValueOnce({ rows: rows.map(row => ({ ...row, metric_key: "completedTranscriptions" })) });
      expect(await client.summary()).toEqual({ metrics: [] });
    }
  });
});

describe("ordered integration grants", () => {
  const actor = user as NonNullable<TrpcContext["user"]>;
  const scopes = Object.keys(apps) as AppScope[];
  const pairs = scopes.flatMap(source => scopes
    .filter(target => source !== target).map(target => ({ source, target })));

  it.each(pairs)("requires distinct export/import flags for $source to $target", ({ source, target }) => {
    expect(pairs).toHaveLength(30);
    const query = integrationGrant(source, target, actor);
    const { params, sql } = new PgDialect().sqlToQuery(query);
    expect(sql).toContain("other.user_open_id = m.user_open_id");
    expect(sql).toContain("reg.verification_status = 'VERIFIED'");
    expect(sql).toContain("u.status = 'active'");
    expect(params).toEqual([user.openId, user.tenantRole, user.id, user.role, `integration.${source}.${target}.export`,
      `integration.${source}.${target}.import`, tenantId]);
    expect(sql.match(/status = 'ENABLED'/g)).toHaveLength(2);
    expect(sql).toContain("s.suspended_at IS NULL");
  });

  it("rejects self-grants, inherited keys, invalid scopes and missing identity", () => {
    for (const name of scopes) {
      expect(() => integrationGrant(name, name, actor)).toThrow();
    }
    for (const name of ["", "*", "constructor", "__proto__", "smart-house", null, ["farm"]]) {
      expect(() => integrationGrant(name as AppScope, "house", actor)).toThrow();
      expect(() => integrationGrant("house", name as AppScope, actor)).toThrow();
    }
    expect(() => integrationGrant("business", "office", { ...actor, tenantId: "default" })).toThrow();
    expect(() => integrationGrant("business", "office", { ...actor, openId: "" })).toThrow();
    expect(() => integrationGrant("business", "office", { ...actor, tenantRole: null })).toThrow();
    expect(() => integrationGrant("business", "office", { ...actor, id: 0 })).toThrow();
  });
});
