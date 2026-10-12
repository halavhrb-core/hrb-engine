import { beforeAll, afterEach, describe, it, expect, vi } from "vitest";
import { sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { getDb } from "../db";
import { siteLiveRouter } from "./siteLive";
import { siteOperationsRouter } from "./siteOperations";
const url = process.env.DATABASE_URL || "",
  suite = url.startsWith("postgres") ? describe : describe.skip;
const a = "qr-idem-a-" + Date.now(),
  b = "qr-idem-b-" + Date.now();
let db: NonNullable<Awaited<ReturnType<typeof getDb>>>;
const users = new Map<string, number>(),
  sites = new Map<string, number>();
const ctx = (tenantId: string) =>
  ({
    user: {
      id: users.get(tenantId),
      tenantId,
      role: "admin",
      tenantRole: "owner",
      status: "active",
      openId: "synthetic-qr",
    },
    req: { headers: {} },
    res: {},
  }) as never;
const api = (tenant = a) => siteLiveRouter.createCaller(ctx(tenant));
const payload = (tenant = a) => ({
  siteId: sites.get(tenant)!,
  name: "Synthetic QR invitation",
  source: "BROWSER_CAMERA" as const,
  allowRecording: false,
  requestId: randomUUID(),
});
suite("site invitation exactly-once creation and privacy", () => {
  afterEach(() => vi.unstubAllEnvs());
  beforeAll(async () => {
    if (!/test|verify|acceptance/.test(new URL(url).pathname))
      throw new Error("DISPOSABLE_DATABASE_REQUIRED");
    db = (await getDb())!;
    for (const tenant of [a, b]) {
      await db.execute(
        sql`INSERT INTO tenants(id,name,plan,is_active,settings) VALUES(${tenant},${tenant},'full_platform',true,'{"enterprise":{"enabledModules":["monitoring","locations"]}}'::jsonb)`
      );
      await db.execute(
        sql`INSERT INTO tenant_registrations(tenant_id,legal_name,verification_status,verified_at,verified_by,evidence) VALUES(${tenant},${tenant},'VERIFIED',now(),'test','{}'::jsonb)`
      );
      await db.execute(
        sql`INSERT INTO tenant_subscriptions(tenant_id,plan_code,status,activated_at,auto_renew) VALUES(${tenant},'FULL_PLATFORM','ACTIVE',now(),false)`
      );
      await db.execute(
        sql`INSERT INTO legal_data_admissions(tenant_id,status,isolation_revision,privacy_notice_version,dpa_version,retention_policy_version,incident_response_version,data_residency_reviewed,cross_border_processing,approved_by,approved_at,evidence) VALUES(${tenant},'APPROVED','TEST','TEST','TEST','TEST','TEST',true,false,'test',now(),'{}'::jsonb)`
      );
      const row = await db.execute(
        sql`INSERT INTO users(openid,name,loginmethod,role,tenant_id,status) VALUES(${tenant},'Synthetic','test','admin',${tenant},'active') RETURNING id`
      );
      users.set(tenant, Number(row.rows[0].id));
      sites.set(
        tenant,
        (
          await siteOperationsRouter
            .createCaller(ctx(tenant))
            .saveSite({
              code: "QR",
              name: "Synthetic QR site",
              profile: { type: "factory" },
            })
        ).id
      );
    }
  });
  const key = () =>
    vi.stubEnv(
      "JWT_SECRET",
      "synthetic-test-only-qr-key-not-production-123456"
    );
  it("eight concurrent retries return exactly one original invitation and token", async () => {
    key();
    const input = payload();
    const results = await Promise.all(
      Array.from({ length: 8 }, () => api().create(input))
    );
    expect(new Set(results.map(r => r.id)).size).toBe(1);
    expect(new Set(results.map(r => r.token)).size).toBe(1);
    expect(results.filter(r => !r.deduplicated)).toHaveLength(1);
    const rows = await db.execute(
      sql`SELECT count(*)::int AS n FROM business_onboarding_audit_log WHERE tenant_id=${a} AND action='SITE_LINK_INVITED' AND subject_ref=${results[0].id}`
    );
    expect(rows.rows[0].n).toBe(1);
  });
  it("rejects changed payload under the same request ID", async () => {
    key();
    const input = payload();
    await api().create(input);
    await expect(
      api().create({ ...input, allowRecording: true })
    ).rejects.toThrow();
    await expect(api().create({ ...input, name: "Altered" })).rejects.toThrow();
  });
  it("same client request ID cannot leak across tenants", async () => {
    key();
    const input = payload();
    const first = await api().create(input);
    const other = await api(b).create({
      ...payload(b),
      requestId: input.requestId,
    });
    expect(first.id).not.toBe(other.id);
    expect(first.token).not.toBe(other.token);
    await expect(
      api(b).preview({ id: first.id, token: first.token })
    ).rejects.toThrow();
  });
  it.each(["expired", "revoked", "accepted"])(
    "never reissues a %s grant",
    async mode => {
      key();
      const input = payload();
      const result = await api().create(input);
      if (mode === "expired")
        await db.execute(
          sql`UPDATE site_live_links SET invite_expires_at=now()-interval '1 second' WHERE id=${result.id}`
        );
      else if (mode === "revoked") await api().revoke({ id: result.id });
      else
        await api().claim({
          id: result.id,
          token: result.token,
          consent: true,
        });
      await expect(api().create(input)).rejects.toThrow();
      const rows = await db.execute(
        sql`SELECT count(*)::int AS n FROM site_live_links WHERE tenant_id=${a} AND id=${result.id}`
      );
      expect(rows.rows[0].n).toBe(1);
    }
  );
  it("key change fails closed without generating another link", async () => {
    key();
    const input = payload();
    const result = await api().create(input);
    vi.stubEnv("JWT_SECRET", "another-synthetic-secret-at-least-32-characters");
    await expect(api().create(input)).rejects.toThrow();
    const row = await db.execute(
      sql`SELECT * FROM site_live_links WHERE tenant_id=${a} AND id=${result.id}`
    );
    expect(JSON.stringify(row.rows[0])).not.toContain(result.token);
  });
  it("requires a signing secret for recoverable creation but preserves legacy callers", async () => {
    vi.stubEnv("JWT_SECRET", "");
    const input = payload();
    await expect(api().create(input)).rejects.toThrow();
    const { requestId, ...legacy } = input;
    expect((await api().create(legacy)).id).toBeTruthy();
  });
});
