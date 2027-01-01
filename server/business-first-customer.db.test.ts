import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import express from "express";
import pg from "pg";
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest";
import { INDIVIDUAL_TERMS_VERSION } from "@shared/individualAccount";
import { TRIAL_TERMS_VERSION } from "@shared/trialTerms";
import { registerSubscriptionSignupRoutes } from "./_core/subscriptionSignupRoutes";
import { attachTenantMembership } from "./_core/tenantMembership";
import { getUserByOpenId } from "./db";
import { appRouter } from "./routers";
import { authRouter } from "./auth/router";
import { COOKIE_NAME } from "@shared/const";
import { inbox } from "./testing/otpInbox";
import type { TrpcContext } from "./_core/context";

// Session signing is configured at import time. Use a throwaway key even on CI.
vi.hoisted(() => {
  vi.stubEnv("JWT_SECRET", crypto.randomUUID() + crypto.randomUUID());
});
afterAll(() => vi.unstubAllEnvs());
const databaseUrl = process.env.DATABASE_URL;
const suite = databaseUrl ? describe : describe.skip;
const pool = new pg.Pool({ connectionString: databaseUrl });
const terms = {
  termsAccepted: true,
  termsVersion: TRIAL_TERMS_VERSION,
} as const;
const owner = (user: TrpcContext["user"]) =>
  appRouter.createCaller({
    user,
    req: { headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  });
async function workspace() {
  const tenantId = "trial-" + randomUUID();
  await pool.query(
    "INSERT INTO tenants(id,name,plan,is_active) VALUES($1::text,$1::text,'trial',true)",
    [tenantId]
  );
  const row = await pool.query(
    `INSERT INTO users(openid, name, role, tenant_id, status)
    VALUES($1::text,$1::text,'admin',$1,'active') RETURNING id`,
    [tenantId]
  );
  const user = {
    id: row.rows[0].id,
    tenantId,
    openId: tenantId,
    role: "admin",
    status: "active",
  } as NonNullable<TrpcContext["user"]>;
  return { tenantId, user, api: owner(user).businessOnboarding };
}

suite("Madar first business customer on disposable PostgreSQL", () => {
  beforeAll(() => {
    const url = new URL(databaseUrl!);
    if (
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
      url.searchParams.has("host") ||
      url.searchParams.has("database") ||
      !/^\/hrb_(?:test(?:_verify_\d{14}_\d+)?|acceptance(?:_test)?|e2e)$/.test(
        url.pathname
      )
    )
      throw Error("LOCAL_TEST_DATABASE_REQUIRED");
  });
  afterAll(async () => {
    await pool.end();
  });

  it("requires consent and admin authority before the first legacy activation", async () => {
    const { api, user } = await workspace();
    expect((await api.journey()).subscription.canStart).toBe(true);
    await expect(
      api.startTrialActivation({ ...terms, termsVersion: "old" } as never)
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      owner({ ...user, role: "user" }).businessOnboarding.startTrialActivation(
        terms
      )
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect((await api.journey()).subscription.entitled).toBe(false);
  });

  it("serializes four starts into one trial, one fixed window and one receipt", async () => {
    const { tenantId, api } = await workspace();
    const results = await Promise.all(
      Array.from({ length: 4 }, () => api.startTrialActivation(terms))
    );
    expect(results.filter(x => !x.idempotent)).toHaveLength(1);
    const read = async () =>
      (
        await pool.query(
          `SELECT s.trial_end, s.trial_end = j.trial_ends_at AS aligned,
      (SELECT count(*)::int FROM business_onboarding_audit_log WHERE tenant_id = $1
        AND action='TRIAL_ACTIVATION_STARTED' AND detail->'trialAcceptance'->>'version'=$2) AS receipts
      FROM tenant_subscriptions s JOIN business_activation_journeys j USING(tenant_id)
      WHERE s.tenant_id=$1`,
          [tenantId, TRIAL_TERMS_VERSION]
        )
      ).rows[0];
    const first = await read();
    expect(first).toMatchObject({ aligned: true, receipts: 1 });
    await api.startTrialActivation(terms);
    expect(await read()).toEqual(first);
    expect((await api.journey()).subscription).toMatchObject({
      entitled: true,
      canStart: false,
      daysRemaining: 30,
    });
  });

  it.each([
    "ACTIVE",
    "EXPIRED",
    "PAST_DUE",
    "CANCELLED",
    "SUSPENDED",
    "TRIAL",
    "PENDING",
  ])(
    "preserves a prior %s subscription and never reopens an expired trial",
    async status => {
      const { tenantId, api } = await workspace();
      await pool.query(
        `INSERT INTO tenant_subscriptions(tenant_id,status,trial_start,trial_end)
        VALUES ($1,$2,now()-interval '31 days',now()-interval '1 day')`,
        [tenantId, status]
      );
      await expect(api.startTrialActivation(terms)).rejects.toMatchObject({
        code: "PRECONDITION_FAILED",
      });
      const row = (
        await pool.query(
          "SELECT status,trial_end < now() AS past FROM tenant_subscriptions WHERE tenant_id=$1",
          [tenantId]
        )
      ).rows[0];
      expect(row).toEqual({ status, past: true });
      expect((await api.journey()).subscription).toMatchObject({
        entitled: status === "ACTIVE",
        canStart: false,
      });
    }
  );

  it.each(["GROCERY", "SPARE_PARTS"] as const)(
    "serializes %s setup, verifies replays and closes the draft on rollback",
    async sector => {
      const { tenantId, user, api } = await workspace();
      const client = owner(user).flexibleOnboarding;
      const input = {
        sector,
        mode: "GUIDED_STOCK_FILL" as const,
        idempotencyKey: randomUUID(),
      };
      await pool.query("UPDATE tenants SET settings=$2::jsonb WHERE id=$1", [
        tenantId,
        JSON.stringify({ enterprise: { enabledModules: ["inventory"] } }),
      ]);
      await api.startTrialActivation(terms);
      await expect(client.start(input)).rejects.toMatchObject({
        code: "PRECONDITION_FAILED",
      });
      await pool.query(
        "INSERT INTO tenant_registrations(tenant_id,legal_name,verification_status,verified_at,verified_by,evidence) VALUES ($1::text,$1::text,'VERIFIED',now(),'test','{}'::jsonb)",
        [tenantId]
      );
      await pool.query(
        `INSERT INTO legal_data_admissions(tenant_id,status,isolation_revision,privacy_notice_version,dpa_version,retention_policy_version,incident_response_version,data_residency_reviewed,cross_border_processing,approved_by,approved_at,evidence)
      VALUES ($1,'APPROVED','test','test','test','test','test',true,false,'test',now(),'{}'::jsonb)`,
        [tenantId]
      );
      const results = await Promise.all([
        client.start(input),
        client.start(input),
        client.start(input),
      ]);
      expect(results.filter(r => !r.idempotent)).toHaveLength(1);
      expect(new Set(results.map(r => r.runId)).size).toBe(1);
      const { runId, intakeBatchId } = results[0];
      expect(
        (
          await pool.query(
            "SELECT count(*)::int AS n FROM intake_batches WHERE tenant_id=$1",
            [tenantId]
          )
        ).rows[0].n
      ).toEqual(1);
      await expect(
        client.start({ ...input, mode: "CREATE_FROM_ZERO" })
      ).rejects.toMatchObject({ code: "CONFLICT" });
      await expect(
        client.start({
          ...input,
          sector: "GENERIC_INVENTORY",
          idempotencyKey: randomUUID(),
        })
      ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
      const record = { name: "صنف تجريبي", externalId: "trial-1", quantity: 7 };
      const stage = () => client.stageRows({ runId, rows: [record] });
      const outcomes = await Promise.all([stage(), stage()]);
      expect(outcomes.map(o => o.staged).sort()).toEqual([0, 1]);
      expect(outcomes.map(o => o.duplicate).sort()).toEqual([0, 1]);
      await expect(
        client.stageRows({
          runId,
          rows: [
            { ...record, externalId: "trial-2" },
            { ...record, quantity: 99 },
          ],
        })
      ).rejects.toMatchObject({ code: "CONFLICT" });
      const rows = await pool.query(
        "SELECT record_ordinal,normalized_payload FROM intake_staging_records WHERE tenant_id=$1 AND batch_id=$2",
        [tenantId, intakeBatchId]
      );
      expect(rows.rowCount).toBe(1);
      expect(rows.rows[0]).toMatchObject({
        record_ordinal: 1,
        normalized_payload: { quantity: 7 },
      });
      await client.rollbackRun({ runId, reason: "Discard synthetic draft" });
      await expect(stage()).rejects.toMatchObject({ code: "CONFLICT" });
      expect(
        (
          await pool.query(
            "SELECT 1 FROM intake_canonical_writes WHERE tenant_id=$1",
            [tenantId]
          )
        ).rowCount
      ).toBe(0);
    },
    15000
  );

  it.each(["individual", "business"])("verifies %s signup, fresh sign-in and isolation using loopback SMTP", async kind => {
    const individual = kind === "individual";
    const consent = individual
      ? { termsAccepted: true, termsVersion: INDIVIDUAL_TERMS_VERSION, accountType: kind, profession: "supervisor" }
      : terms;
    vi.stubEnv("HRB_APP_SCOPE","business");
    const email = randomUUID() + "@example.invalid";
    const businessName = "منشأة تجريبية";
    const receipt = await inbox(email);
    vi.stubEnv("PLATFORM_OWNER_USER_IDS", "");
    vi.stubEnv("PLATFORM_SUPPORT_USER_IDS", "");
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("HRB_TEST_EMAIL_RECIPIENT", email);
    vi.stubEnv("HRB_TEST_SMTP_CAPTURE", "true");
    vi.stubEnv("SMTP_HOST", "127.0.0.1");
    for (const name of [
      "SMTP_USER",
      "SMTP_PASS",
      "RESEND_FROM",
      "RESEND_API_KEY",
    ])
      vi.stubEnv(name, "");
    const server = express();
    server.use(express.json());
    registerSubscriptionSignupRoutes(server);
    server.use("/api/auth", authRouter);
    const http = server.listen(0, "127.0.0.1");
    onTestFinished(async () => {
      await new Promise<void>(resolve => http.close(() => resolve()));
    });
    await once(http, "listening");
    const base =
      "http://127.0.0.1:" + (http.address() as AddressInfo).port + "/api/";
    const post = (path: string, body: object, cookie = "") =>
      fetch(base + path, {
        method: "POST",
        headers: {
          Origin: "https://hrb.it.com",
          "Content-Type": "application/json",
          Cookie: cookie,
        },
        body: JSON.stringify(body),
      });
    expect((await post("auth/subscription/start", { email })).status).toBe(400);
    expect(
      (await post("auth/subscription/start", { email, ...consent })).status
    ).toBe(202);
    expect(receipt.proof.length).toBe(6);
    expect(
      (await pool.query("SELECT 1 FROM users WHERE email=$1", [email])).rowCount
    ).toBe(0);
    const body = { email, ...consent, ownerName: "مالك تجريبي", ...(individual ? {} : { businessName }) };
    expect(
      (await post("auth/subscription/verify", { ...body, code: receipt.proof === "000000" ? "000001" : "000000" }))
        .status
    ).toBe(401);
    const signup = await post("auth/subscription/verify", {
      ...body,
      code: receipt.proof,
    });
    expect(signup.status).toBe(201);
    const { redirectTo, tenantId } = await signup.json();
    expect(redirectTo).toBe(individual ? "/subscriber" : "/activation");
    expect(tenantId).not.toBe("platform");
    let cookie = signup.headers.get("set-cookie")!.split(";")[0];
    const status = async () =>
      (
        await fetch(base + "subscription/status", {
          headers: { Cookie: cookie },
        })
      ).json();
    expect(await status()).toMatchObject({
      tenantId,
      entitled: true,
      autoRenew: false,
      daysRemaining: 30,
    });
    expect((await fetch(base + "subscription/status")).status).toBe(401);
    expect(
      (await post("auth/subscription/verify", { ...body, code: receipt.proof }))
        .status
    ).toBe(401);
    const logout = await post("auth/logout", {}, cookie);
    expect(logout.status).toBe(200);
    expect(logout.headers.getSetCookie().some(c => c.startsWith(COOKIE_NAME+"=;"))).toBe(true);
    // Model a later login from a fresh browser, without the enrolment cookie.
    // Only age the marked, already consumed test receipt on this disposable DB.
    await pool.query("UPDATE otp_codes SET created_at=now()-interval '2 minutes' WHERE email=$1 AND used AND purpose='email_verify'", [email]);
    receipt.proof="";
    expect((await post("auth/request-otp", {email})).status).toBe(202);
    expect(receipt.proof.length).toBe(6);
    const login = await post("auth/verify-otp", {email,code:receipt.proof});
    expect(login.status).toBe(200);
    expect(await login.json()).toMatchObject({success:true,user:{tenantId,isPlatformOwner:false}});
    const fresh = login.headers.getSetCookie().find(c=>c.startsWith(COOKIE_NAME+"="))?.split(";")[0];
    expect(Boolean(fresh)).toBe(true);
    cookie = fresh!;
    const session = await fetch(base+"subscription/status", { headers:{Cookie:fresh!,"x-tenant-id":"platform"} });
    expect(await session.json()).toMatchObject({tenantId,entitled:true,autoRenew:false});
    expect((await post("auth/verify-otp", {email,code:receipt.proof})).status).toBe(401);
    expect((await fetch(base+"auth/owner/mail",{headers:{Cookie:fresh!}})).status).toBe(403);
    const openId = (
      await pool.query("SELECT openid FROM users WHERE email=$1", [email])
    ).rows[0].openid;
    const admin = await attachTenantMembership(
      (await getUserByOpenId(openId))!
    );
    const client = owner(admin);
    expect(admin.tenantId).toBe(tenantId);
    expect(
      (await client.modules.canAccessRoute({ route: "/activation" })).allowed
    ).toBe(true);
    expect((await client.businessOnboarding.journey()).realDataAllowed).toBe(
      false
    );
    if (individual) {
      expect((await client.modules.canAccessRoute({route:"/advisor"})).allowed).toBe(true);
      const state = await client.tenantAdvisor.status();
      expect(state.privateMediaReady).toBe(false);
      expect(state.ai.canUseAdvisor).toBe(false);
      for (const [message, phrase] of [
        ["من أنت؟", "أنا إلياس"],
        ["كيف أسجل بدون منشأة؟", "حساب فردي"],
        ["كيف أستخدم المرفقات؟", "على جهازك"],
        ["كيف أبدأ بالمخزون؟", "أنا إلياس"],
      ]) {
        const answer = await client.tenantAdvisor.ask({message,history:[]});
        expect(answer).toMatchObject({status:"LOCAL_READY",provider:"HRB Internal"});
        expect(answer.response).toContain(phrase);
      }
      const profile = await pool.query(
        "SELECT settings->'profile' AS profile FROM tenants WHERE id=$1", [tenantId]);
      expect(profile.rows[0].profile).toEqual({accountType:"individual",profession:"supervisor"});
      const register = await pool.query("SELECT 1 FROM tenant_registrations WHERE tenant_id=$1 AND verification_status='VERIFIED'",[tenantId]);
      expect(register.rowCount).toBe(0);
      return;
    }
    const stock = {
      sku: "FIRST",
      name: "صنف أول",
      quantity: 5,
      minQuantity: 1,
      reorderPoint: 2,
      unitCost: 10,
      sellPrice: 15,
    };
    await expect(client.inventory.createItem(stock)).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
    await client.businessOnboarding.submitBusinessIdentity({
      legalName: businessName,
    });
    const operator = await workspace();
    vi.stubEnv("PLATFORM_OWNER_USER_IDS", String(operator.user.id));
    const review = owner({
      ...operator.user,
      tenantId: "platform",
    }).businessOnboarding;
    const proof = {
      tenantId,
      decision: "VERIFY",
      evidenceReference: "fixture-only",
    } as const;
    await expect(
      client.businessOnboarding.reviewBusinessIdentity(proof)
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await review.reviewBusinessIdentity(proof);
    await expect(client.inventory.createItem(stock)).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
    await review.approveLegalDataAdmission({
      tenantId,
      isolationRevision: "test",
      privacyNoticeVersion: "test",
      dpaVersion: "test",
      retentionPolicyVersion: "test",
      incidentResponseVersion: "test",
      dataResidencyReviewed: true,
      crossBorderProcessing: false,
      evidenceReference: "fixture-only",
    });
    const wh = await client.inventory.createWarehouse({
      name: "المستودع الأول",
      code: "FIRST",
    });
    const item = await client.inventory.createItem({
      ...stock,
      warehouseId: Number(wh.id),
    });
    const move = {
      itemId: Number(item.id),
      sector: "inventory",
      type: "sale",
      quantity: 2,
      expectedQuantity: 5,
    } as const;
    expect((await client.inventory.moveStock(move)).quantityAfter).toBe(3);
    await expect(client.inventory.moveStock(move)).rejects.toMatchObject({
      code: "CONFLICT",
    });
    expect(Number((await client.inventory.listItems({}))[0].quantity)).toBe(3);
    const cancellations = await Promise.all(
      [1, 2, 3].map(async () =>
        (await post("subscription/cancel", {}, cookie)).json()
      )
    );
    expect(cancellations.filter(x => x.idempotent === false)).toHaveLength(1);
    expect(cancellations.filter(x => x.idempotent === true)).toHaveLength(2);
    expect(await status()).toMatchObject({
      entitled: false,
      status: "CANCELLED",
      daysRemaining: 0,
    });
    await expect(
      client.businessOnboarding.startTrialActivation(terms)
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    await expect(client.inventory.listItems({})).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
  }, 15000);
});
