import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { TrpcContext } from "./_core/context";
import { sourceAgentRouter } from "./routers/sourceAgent";

const { getDb, execute } = vi.hoisted(() => ({ getDb: vi.fn(), execute: vi.fn() }));
vi.mock("./db", () => ({ getDb }));

function caller(tenantId = "tenant-a", id = 512) {
  return sourceAgentRouter.createCaller({
    user: { id, role: "admin", status: "active", tenantId, openId: "verified-owner" },
    req: { headers: { "x-tenant-id": "tenant-b" } },
    res: {},
  } as unknown as TrpcContext);
}

const ask = { agentId: "tenant-context", question: "ما وضع منشأتي؟" };
const row = {
  source_id: "context-a",
  classification: "TENANT_APPROVED_SOURCE",
  tags: '["tenant-context"]',
  version: 1,
  sha256: "a".repeat(64),
  storage_path: "never-echo-storage-path",
};

describe("sourceAgent sovereign evidence isolation", () => {
  beforeEach(() => {
    vi.stubEnv("PLATFORM_OWNER_USER_IDS", "512");
    vi.stubEnv("HRB_RUNTIME_ZONE", "sovereign");
    vi.stubEnv("GOOGLE_CLOUD_REGION", "me-central2");
    getDb.mockResolvedValue({ execute });
    execute.mockResolvedValue({ rows: [] });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetAllMocks();
  });

  it.each(["coordinator", "platform-maintenance", "market-research", "homepage"])(
    "%s cannot query the database or see runtime metadata even on a sovereign process", async agentId => {
      const client = caller();
      const response = await client.ask({ ...ask, agentId });
      expect(response).toMatchObject({ pg_evidence: [], tenant_scope: "FILE_SOURCES_ONLY" });
      expect(response).not.toHaveProperty("runtime_status");
      expect(await client.agentHealth({ agentId })).toMatchObject({ pg_sources: 0, pg_verified: 0 });
      expect(getDb).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["control", "me-central2"], ["showcase", "me-central2"], ["", "me-central2"],
    ["sovereign", "me-central1"], ["sovereign", ""],
  ])("blocks tenant reads in zone '%s' and region '%s'", async (zone, region) => {
    vi.stubEnv("HRB_RUNTIME_ZONE", zone);
    vi.stubEnv("GOOGLE_CLOUD_REGION", region);
    const client = caller();
    expect(await client.ask(ask)).toMatchObject({ pg_evidence: [], status: "REFUSED_NO_VERIFIED_SOURCE" });
    expect(await client.agentHealth({ agentId: ask.agentId })).toMatchObject({ pg_sources: 0 });
    await expect(client.runtimeStatus()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(getDb).not.toHaveBeenCalled();
  });

  it("denies caller-supplied tenant scope, unknown agent IDs, placeholder tenants and non-owners", async () => {
    const client = caller();
    const forged = { ...ask, tenant_id: "tenant-b" };
    await expect(client.ask(forged)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(await client.ask({ ...ask, agentId: "unknown" })).toMatchObject({ status: "AGENT_NOT_FOUND" });
    expect(await caller("default").ask(ask)).toMatchObject({ pg_evidence: [] });
    await expect(caller("tenant-a", 513).ask(ask)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller("tenant-a", 513).runtimeStatus()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(client.coordinatorStatus()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(getDb).not.toHaveBeenCalled();
  });

  it("does not turn a credential refusal into a PostgreSQL answer", async () => {
    execute.mockResolvedValue({ rows: [row] });
    const response = await caller().ask({ ...ask, question: "ما هي كلمة المرور؟" });
    expect(response).toMatchObject({ status: "REFUSED_NO_VERIFIED_SOURCE", pg_evidence: [] });
    expect(response).not.toHaveProperty("runtime_status");
    expect(getDb).not.toHaveBeenCalled();
  });

  it("requires active server membership, current verified version and matching source tags", async () => {
    const rows = [
      row, { ...row, tags: '["market"]' }, { ...row, tags: '"tenant-context"' },
      { ...row, tags: "bad JSON" }, { ...row, tags: '["tenant-context",null]' },
      { ...row, classification: "OWNER_APPROVED_SOURCE" }, { ...row, sha256: "bad" },
    ];
    execute.mockResolvedValueOnce({ rows }) // tenant evidence
      .mockResolvedValueOnce({ rows: [{ invoice_count: 0, line_id: null }] }) // automatic comparison
      .mockResolvedValueOnce({ rows: [] }) // owner runtime
      .mockResolvedValueOnce({ rows }); // health
    const client = caller();
    const response = await client.ask(ask);
    expect(response).toMatchObject({ status: "ANSWERABLE", tenant_scope: "SERVER_VERIFIED_MEMBERSHIP" });
    expect(response.pg_evidence).toHaveLength(1);
    expect(response.pg_evidence[0]).toMatchObject({ source_id: row.source_id, sha256: row.sha256 });
    expect(JSON.stringify(response)).not.toContain(row.storage_path);
    expect(await client.agentHealth({ agentId: ask.agentId })).toMatchObject({ pg_verified: 1, pg_sources: 1 });

    const query = new PgDialect().sqlToQuery(execute.mock.calls[0][0]);
    expect(query.params.slice(0, 2)).toEqual(["verified-owner", "tenant-a"]);
    expect(query.params).not.toContain("tenant-b");
    expect(query.sql).toContain("tm.status = 'active'");
    expect(query.sql).toContain("sr.tenant_id = tm.tenant_id");
    expect(query.sql).toContain("sv.tenant_id = sr.tenant_id");
    expect(query.sql).toContain("sv.version = sr.current_version");
    expect(query.sql).toContain("sv.status = 'VERIFIED'");
    expect(query.sql).toContain("sr.revoked_at IS NULL");
    expect(query.sql).not.toContain("storage_path");
    const oauth = new PgDialect().sqlToQuery(execute.mock.calls[2][0]);
    expect(oauth.params).toEqual(["verified-owner", "tenant-a"]);
    expect(oauth.sql).toContain("tm.tenant_id = op.tenant_id");
  });
});
