import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { User } from "../drizzle/schema";
import type { TrpcContext } from "./_core/context";
import { getDb } from "./db";
import { router } from "./_core/trpc";
import { integrationsRouter } from "./routers/integrations";
const admission = vi.hoisted(() => ({ blocked: false }));
vi.mock("./_core/legalDataAdmission", async original => ({
  ...(await original<typeof import("./_core/legalDataAdmission")>()),
  assertLegalDataAdmission: vi.fn(async () => {
    if (admission.blocked) throw new Error("ADMISSION_BLOCKED");
  }),
}));
const d = process.env.DATABASE_URL?.startsWith("postgres")
  ? describe
  : describe.skip;
const suffix = Date.now().toString(36);
const a = "connections-a-" + suffix,
  b = "connections-b-" + suffix;
const mounted = router({ integrations: integrationsRouter });
const caller = (tenantId: string, role: "admin" | "user" = "admin") =>
  mounted.createCaller({
    user: {
      id: 990501,
      openId: "synthetic-connections",
      tenantId,
      role,
      status: "active",
    } as User,
    req: { headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  });
d("customer connections persist and enforce tenant boundaries", () => {
  let db: NonNullable<Awaited<ReturnType<typeof getDb>>>;
  const previousKey = process.env.HRB_SECRET_ENCRYPTION_KEY;
  beforeAll(async () => {
    db = (await getDb())!;
    process.env.HRB_SECRET_ENCRYPTION_KEY = "ab".repeat(32);
    await db.execute(
      sql`INSERT INTO tenants(id,name,plan,is_active,settings) VALUES(${a},'Synthetic connections A','full_platform',true,'{"enabledModules":["integrations","locations","settings"]}'::jsonb),(${b},'Synthetic connections B','full_platform',true,'{"enabledModules":["integrations","locations","settings"]}'::jsonb)`
    );
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    if (previousKey === undefined) delete process.env.HRB_SECRET_ENCRYPTION_KEY;
    else process.env.HRB_SECRET_ENCRYPTION_KEY = previousKey;
    // Fixtures and append-only audit records remain in the disposable test database.
  });
  it("saves metadata and reloads it without claiming provider success", async () => {
    expect(
      await caller(a).integrations.saveSetup({
        integrationId: "salla",
        sourceAlias: "متجر ألف",
      })
    ).toEqual({ saved: true, providerConnected: false });
    const saved = await caller(a).integrations.getSetup({
      integrationId: "salla",
    });
    expect(saved.setup?.sourceAlias).toBe("متجر ألف");
    expect(saved.status).toBe("AWAITING_AUTHORIZATION");
    expect(
      (await caller(b).integrations.getSetup({ integrationId: "salla" })).setup
    ).toBeNull();
  });
  it("persists mobile Hik-Connect requests without external calls or live status, isolates tenants and rejects members", async () => {
    const request = vi.fn();
    vi.stubGlobal("fetch", request);
    try {
      const input = {
        integrationId: "hik_connect",
        sourceAlias: "Test Recorder",
        productVersion: "DS-7208HQHI-K1",
      };
      expect(await caller(a).integrations.saveSetup(input)).toEqual({
        saved: true,
        providerConnected: false,
      });
      await caller(a).integrations.saveSetup(input);
      const saved = await caller(a).integrations.getSetup({
        integrationId: "hik_connect",
      });
      expect(saved.setup?.sourceAlias).toBe("Test Recorder");
      expect(saved.status).toBe("AWAITING_AUTHORIZATION");
      expect(saved.verification).toBe("UNVERIFIED");
      expect(
        (
          await caller(b).integrations.getSetup({
            integrationId: "hik_connect",
          })
        ).setup
      ).toBeNull();
      await expect(
        caller(a, "user").integrations.saveSetup(input)
      ).rejects.toThrow();
      const rows = await db.execute(
        sql`SELECT count(*)::int AS n FROM integration_registry WHERE tenant_id=${a} AND integration_type='hik_connect'`
      );
      expect(rows.rows[0].n).toBe(1);
      expect(request).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("preserves authorization on repeated setup and never exposes encrypted secrets", async () => {
    const token = "123456:synthetic_bot_token";
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ ok: true, result: { id: 123, is_bot: true } })
          )
      )
    );
    const proof = await caller(a).integrations.saveCredential({
      integrationId: "telegram",
      accessToken: token,
    });
    expect(proof.syncVerified).toBe(false);
    await caller(a).integrations.beginConnection({ integrationId: "telegram" });
    await caller(a).integrations.saveSetup({
      integrationId: "telegram",
      sourceAlias: "بوت المؤسسة",
    });
    const rows = await db.execute(
      sql`SELECT status,is_enabled,config,last_check_result FROM integration_registry WHERE tenant_id=${a} AND integration_type='telegram'`
    );
    expect(rows.rows[0]).toMatchObject({
      status: "AUTH_VERIFIED",
      is_enabled: false,
      last_check_result: "AUTH_OK_NO_SYNC",
    });
    expect(JSON.stringify(rows.rows[0])).not.toContain(token);
    expect(
      JSON.stringify(await caller(a).integrations.connectionCenter())
    ).not.toContain("encryptedCredential");
    expect(
      JSON.stringify(
        await caller(a).integrations.getSetup({ integrationId: "telegram" })
      )
    ).not.toContain("encryptedCredential");
    await expect(
      caller(b).integrations.verifyConnection({ integrationId: "telegram" })
    ).rejects.toThrow();
  });
  it("does not replace saved credentials when provider authorization fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("{}", { status: 401 }))
    );
    const before = await db.execute(
      sql`SELECT config FROM integration_registry WHERE tenant_id=${a} AND integration_type='telegram'`
    );
    await expect(
      caller(a).integrations.saveCredential({
        integrationId: "telegram",
        accessToken: "123456:invalid_token_here",
      })
    ).rejects.toThrow("AUTH_FAILED");
    const after = await db.execute(
      sql`SELECT config FROM integration_registry WHERE tenant_id=${a} AND integration_type='telegram'`
    );
    expect(after.rows).toEqual(before.rows);
    expect(
      (
        await caller(a).integrations.verifyConnection({
          integrationId: "telegram",
        })
      ).verified
    ).toBe(false);
    expect(
      (await caller(a).integrations.getSetup({ integrationId: "telegram" }))
        .status
    ).toBe("DEGRADED");
  });
  it("blocks all provider calls when admission is unavailable", async () => {
    admission.blocked = true;
    const request = vi.fn();
    vi.stubGlobal("fetch", request);
    try {
      await expect(
        caller(a).integrations.saveCredential({
          integrationId: "telegram",
          accessToken: "123456:synthetic_bot_token",
        })
      ).rejects.toThrow("ADMISSION_BLOCKED");
      expect(request).not.toHaveBeenCalled();
    } finally {
      admission.blocked = false;
    }
  });
  it("saves and reloads tenant templates, rejecting duplicate names and unavailable modules", async () => {
    const saved = await caller(a).integrations.saveTemplate({
      name: "خطوات المتجر",
      steps: ["sites", "integrations"],
    });
    expect((await caller(a).integrations.listTemplates())[0]).toEqual(saved);
    expect(await caller(b).integrations.listTemplates()).toEqual([]);
    await expect(
      caller(a).integrations.saveTemplate({
        name: "خطوات المتجر",
        steps: ["sites"],
      })
    ).rejects.toThrow();
    await expect(
      caller(a).integrations.saveTemplate({
        name: "كاميرات",
        steps: ["cameras"],
      })
    ).rejects.toThrow();
  });
  it("keeps legacy routes blocked and rejects non-manager writes", async () => {
    await expect(caller(a).integrations.list()).rejects.toThrow();
    await expect(
      caller(a, "user").integrations.saveSetup({
        integrationId: "salla",
        sourceAlias: "متجر",
      })
    ).rejects.toThrow();
    await expect(caller(a).integrations.catalog()).rejects.toThrow();
  });
});
