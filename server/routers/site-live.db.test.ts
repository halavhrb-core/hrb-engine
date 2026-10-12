import { beforeAll, afterEach, describe, it, expect, vi } from "vitest";
import { sql } from "drizzle-orm";
import { randomUUID, createHash, createHmac } from "node:crypto";
import { getDb } from "../db";
import { siteLiveRouter } from "./siteLive";
import { siteOperationsRouter } from "./siteOperations";
const url = process.env.DATABASE_URL ?? "";
const suite = url.startsWith("postgres") ? describe : describe.skip;
const a = "site-live-a-" + Date.now(),
  b = "site-live-b-" + Date.now();
let db: NonNullable<Awaited<ReturnType<typeof getDb>>>;
const users = new Map<string, number>(),
  sites = new Map<string, number>();
const ctx = (tenantId: string, role = "admin", userId = users.get(tenantId)) =>
  ({
    user: {
      id: userId,
      tenantId,
      role,
      tenantRole: "owner",
      status: "active",
      openId: "synthetic-live",
    },
    req: { headers: {} },
    res: {},
  }) as never;
const api = (tenant = a, role = "admin", id?: number) =>
  siteLiveRouter.createCaller(ctx(tenant, role, id));
const make = () =>
  api().create({
    siteId: sites.get(a)!,
    name: "Synthetic site live",
    source: "BROWSER_CAMERA",
    allowRecording: true,
  });
suite("site live consent, signaling and tenant isolation", () => {
  afterEach(() => vi.unstubAllEnvs());
  beforeAll(async () => {
    if (!/test|verify|acceptance/.test(new URL(url).pathname))
      throw new Error("Disposable DB required");
    db = (await getDb())!;
    for (const t of [a, b]) {
      await db.execute(
        sql`INSERT INTO tenants(id,name,plan,is_active,settings) VALUES(${t},${t},'full_platform',true,'{"enterprise":{"enabledModules":["monitoring","locations"]}}'::jsonb)`
      );
      await db.execute(
        sql`INSERT INTO tenant_registrations(tenant_id,legal_name,verification_status,verified_at,verified_by,evidence) VALUES(${t},${t},'VERIFIED',now(),'test','{}'::jsonb)`
      );
      await db.execute(
        sql`INSERT INTO tenant_subscriptions(tenant_id,plan_code,status,activated_at,auto_renew) VALUES(${t},'FULL_PLATFORM','ACTIVE',now(),false)`
      );
      await db.execute(
        sql`INSERT INTO legal_data_admissions(tenant_id,status,isolation_revision,privacy_notice_version,dpa_version,retention_policy_version,incident_response_version,data_residency_reviewed,cross_border_processing,approved_by,approved_at,evidence) VALUES(${t},'APPROVED','TEST','TEST','TEST','TEST','TEST',true,false,'test',now(),'{}'::jsonb)`
      );
      const u = await db.execute(
        sql`INSERT INTO users(openid,name,loginmethod,role,tenant_id,status) VALUES(${t},'Synthetic','test','admin',${t},'active') RETURNING id`
      );
      users.set(t, Number(u.rows[0].id));
      const site = await siteOperationsRouter.createCaller(ctx(t)).saveSite({
        code: "LIVE",
        name: "Synthetic factory",
        profile: { type: "factory" },
      });
      sites.set(t, site.id);
    }
  });
  it("requires administrator and owned site; rejects anonymous callers", async () => {
    await expect(
      api(a, "user").create({
        siteId: sites.get(a)!,
        name: "Forbidden",
        source: "BROWSER_CAMERA",
      })
    ).rejects.toThrow();
    await expect(
      api().create({
        siteId: sites.get(b)!,
        name: "Wrong tenant",
        source: "BROWSER_CAMERA",
      })
    ).rejects.toThrow();
    await expect(
      siteLiveRouter
        .createCaller({ user: null, req: { headers: {} }, res: {} } as never)
        .list({})
    ).rejects.toThrow();
  });
  it("stores a hash only and exposes no invitation or publisher secrets in lists", async () => {
    const link = await make();
    const stored = await db.execute(
      sql`SELECT invite_hash FROM site_live_links WHERE id=${link.id}`
    );
    expect(stored.rows[0].invite_hash).toBe(
      createHash("sha256").update(link.token).digest("hex")
    );
    const list = await api().list({});
    expect(JSON.stringify(list)).not.toContain(link.token);
    expect(await api(b).list({})).toEqual([]);
  });
  it("does not preview or accept another tenant invitation even with its token", async () => {
    const link = await make();
    await expect(
      api(b).preview({ id: link.id, token: link.token })
    ).rejects.toThrow();
    await expect(
      api(b).claim({ id: link.id, token: link.token, consent: true })
    ).rejects.toThrow();
    expect(
      (await api().preview({ id: link.id, token: link.token })).source
    ).toBe("BROWSER_CAMERA");
  });
  it("claims exactly once under concurrency", async () => {
    const link = await make();
    const claim = { id: link.id, token: link.token, consent: true as const };
    const results = await Promise.allSettled([
      api().claim(claim),
      api().claim(claim),
    ]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter(r => r.status === "rejected")).toHaveLength(1);
  });
  it("exchanges offers, answers and ICE only in the authorized direction", async () => {
    const l = await make(),
      p = await api().claim({ id: l.id, token: l.token, consent: true });
    const source = { id: l.id, publisherToken: p.publisherToken };
    await expect(
      api().signal({
        id: l.id,
        kind: "OFFER",
        payload: { type: "offer", sdp: "v=0" },
      })
    ).rejects.toThrow();
    await expect(
      api().signal({
        ...source,
        kind: "ANSWER",
        payload: { type: "answer", sdp: "v=0" },
      })
    ).rejects.toThrow();
    await api().signal({
      ...source,
      kind: "OFFER",
      payload: { type: "offer", sdp: "v=0" },
    });
    const received = await api().signals({ id: l.id, after: 0 });
    expect(received).toHaveLength(1);
    expect(received[0].kind).toBe("OFFER");
    expect(await api().signals({ ...source, after: 0 })).toHaveLength(0);
    expect(
      await api().signals({ id: l.id, after: Number(received[0].id) })
    ).toHaveLength(0);
    await api().signal({
      id: l.id,
      kind: "ANSWER",
      payload: { type: "answer", sdp: "v=0" },
    });
    expect((await api().signals({ ...source, after: 0 }))[0].kind).toBe(
      "ANSWER"
    );
    await expect(api(b).signals({ ...source, after: 0 })).rejects.toThrow();
    await expect(
      api(a, "admin", users.get(a)! + 999).signals({ ...source, after: 0 })
    ).rejects.toThrow();
  });
  it("rejects malformed signals and tokens", async () => {
    const l = await make(),
      p = await api().claim({ id: l.id, token: l.token, consent: true });
    await expect(
      api().signal({
        id: l.id,
        publisherToken: p.publisherToken,
        kind: "OFFER",
        payload: { type: "answer", sdp: "v=0" },
      })
    ).rejects.toThrow();
    await expect(
      api().signal({
        id: l.id,
        publisherToken: p.publisherToken,
        kind: "ICE",
        payload: {},
      })
    ).rejects.toThrow();
    await expect(
      api().status({ id: l.id, publisherToken: "f".repeat(64) })
    ).rejects.toThrow();
  });
  it("enforces invitation expiry and session expiry", async () => {
    const l = await make();
    await db.execute(
      sql`UPDATE site_live_links SET invite_expires_at=now()-interval '1 second' WHERE id=${l.id}`
    );
    await expect(
      api().claim({ id: l.id, token: l.token, consent: true })
    ).rejects.toThrow();
    const s = await make(),
      p = await api().claim({ id: s.id, token: s.token, consent: true });
    await db.execute(
      sql`UPDATE site_live_links SET session_expires_at=now()-interval '1 second' WHERE id=${s.id}`
    );
    expect((await api().status({ id: s.id })).status).toBe("EXPIRED");
    await expect(
      api().signal({
        id: s.id,
        publisherToken: p.publisherToken,
        kind: "OFFER",
        payload: { type: "offer", sdp: "v=0" },
      })
    ).rejects.toThrow();
  });
  it("revocation immediately closes publisher and viewer signaling", async () => {
    const l = await make(),
      p = await api().claim({ id: l.id, token: l.token, consent: true });
    await expect(api(b).revoke({ id: l.id })).rejects.toThrow();
    await api().revoke({ id: l.id });
    expect((await api().status({ id: l.id })).status).toBe("REVOKED");
    await expect(
      api().status({ id: l.id, publisherToken: p.publisherToken })
    ).rejects.toThrow();
    await expect(
      api().signal({ id: l.id, kind: "READY", payload: {} })
    ).rejects.toThrow();
  });
  it("stopping the source invalidates the publisher grant", async () => {
    const l = await make(),
      p = await api().claim({ id: l.id, token: l.token, consent: true });
    await api().stop({ id: l.id, publisherToken: p.publisherToken });
    expect((await api().status({ id: l.id })).status).toBe("ENDED");
    await expect(
      api().signals({ id: l.id, publisherToken: p.publisherToken, after: 0 })
    ).rejects.toThrow();
  });
  it("issues scoped expiring TURN credentials only after consent", async () => {
    vi.stubEnv(
      "HRB_SITE_LINK_TURN_SECRET",
      "synthetic-relay-secret-not-production"
    );
    vi.stubEnv(
      "HRB_SITE_LINK_TURN_URLS",
      "turn:relay.example.test:3478?transport=udp"
    );
    const l = await make();
    expect((await api().status({ id: l.id })).iceServers).toEqual([]);
    expect((await api().capabilities()).relayConfigured).toBe(true);
    await api().claim({ id: l.id, token: l.token, consent: true });
    const s = await api().status({ id: l.id });
    const credential = s.iceServers[0];
    const expiry = Number(credential.username!.split(":")[0]);
    expect(expiry).toBeGreaterThan(Date.now() / 1000);
    expect(expiry).toBeLessThanOrEqual(new Date(s.expiresAt).getTime() / 1000);
    expect(credential.credential).toBe(
      createHmac("sha1", "synthetic-relay-secret-not-production")
        .update(credential.username!)
        .digest("base64")
    );
    expect(credential.username).not.toContain(a);
    expect(JSON.stringify(s)).not.toContain(
      "synthetic-relay-secret-not-production"
    );
    const other = await make();
    await api().claim({ id: other.id, token: other.token, consent: true });
    expect(
      (await api().status({ id: other.id })).iceServers[0].username
    ).not.toBe(credential.username);
    await api().revoke({ id: l.id });
    expect((await api().status({ id: l.id })).iceServers).toEqual([]);
  });
  it("never renews relay access after session expiry", async () => {
    vi.stubEnv(
      "HRB_SITE_LINK_TURN_SECRET",
      "synthetic-relay-secret-not-production"
    );
    vi.stubEnv(
      "HRB_SITE_LINK_TURN_URLS",
      "turn:relay.example.test:3478?transport=tcp"
    );
    const l = await make();
    await api().claim({ id: l.id, token: l.token, consent: true });
    await db.execute(
      sql`UPDATE site_live_links SET session_expires_at=now()-interval '1 second' WHERE id=${l.id}`
    );
    const status = await api().status({ id: l.id });
    expect(status.status).toBe("EXPIRED");
    expect(status.iceServers).toEqual([]);
  });
  it("database independently rejects a cross-tenant site relationship", async () => {
    await expect(
      db.execute(sql`INSERT INTO site_live_links(id,tenant_id,branch_id,name,source_kind,created_by,invite_hash,invite_expires_at,session_expires_at)
   VALUES(${randomUUID()},${a},${sites.get(b)!},'Cross','BROWSER_CAMERA',${users.get(a)!},${"0".repeat(64)},now()+interval '1 minute',now()+interval '1 hour')`)
    ).rejects.toThrow();
  });
});
