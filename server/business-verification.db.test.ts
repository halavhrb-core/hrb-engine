import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { User } from "../drizzle/schema";
import type { TrpcContext } from "./_core/context";
import { getDb } from "./db";
import { appRouter } from "./routers";

const describeDb = process.env.DATABASE_URL ? describe : describe.skip;
const previousPlatformOwnerIds = process.env.PLATFORM_OWNER_USER_IDS;

type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;

function makeContext(user: User): TrpcContext {
  return {
    user,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: () => undefined } as unknown as TrpcContext["res"],
  };
}

function makeUser(id: number, tenantId: string, openId: string): User {
  const now = new Date();
  return {
    id,
    openId,
    name: openId,
    email: openId + "@example.invalid",
    loginMethod: "integration-test",
    role: "admin",
    createdAt: now,
    updatedAt: now,
    lastSignedIn: now,
    tenantId,
    status: "active",
    oauthProvider: null,
    oauthProviderId: null,
  };
}

describeDb("business verification and legal admission — live PostgreSQL", () => {
  let db: Database | null = null;
  let owner: User | null = null;
  let tenantAdmin: User | null = null;
  const suffix = String(Date.now());
  const ownerTenant = ("verify-owner-" + suffix).slice(0, 63);
  const targetTenant = ("verify-target-" + suffix).slice(0, 63);

  const database = () => {
    if (!db) throw new Error("PostgreSQL fixture is not initialized");
    return db;
  };
  const ownerUser = () => {
    if (!owner) throw new Error("Platform owner fixture is not initialized");
    return owner;
  };
  const targetUser = () => {
    if (!tenantAdmin) throw new Error("Tenant admin fixture is not initialized");
    return tenantAdmin;
  };

  beforeAll(async () => {
    db = await getDb();
    if (!db) throw new Error("DATABASE_URL is set but PostgreSQL is unavailable");

    await db.execute(sql`
      INSERT INTO tenants (id, name, plan, is_active)
      VALUES (${ownerTenant}, 'Platform Verification Owner', 'full_platform', true),
             (${targetTenant}, 'Verification Target', 'trial', true)
    `);

    const ownerRow = await db.execute(sql`
      INSERT INTO users (openid, name, email, loginmethod, role, tenant_id, status)
      VALUES (${"verify-owner-" + suffix}, 'Platform Owner', ${"verify-owner-" + suffix + "@example.invalid"},
              'integration-test', 'admin', ${ownerTenant}, 'active')
      RETURNING id
    `);
    const adminRow = await db.execute(sql`
      INSERT INTO users (openid, name, email, loginmethod, role, tenant_id, status)
      VALUES (${"verify-admin-" + suffix}, 'Tenant Admin', ${"verify-admin-" + suffix + "@example.invalid"},
              'integration-test', 'admin', ${targetTenant}, 'active')
      RETURNING id
    `);

    owner = makeUser(Number(ownerRow.rows[0].id), ownerTenant, "verify-owner-" + suffix);
    tenantAdmin = makeUser(Number(adminRow.rows[0].id), targetTenant, "verify-admin-" + suffix);
    process.env.PLATFORM_OWNER_USER_IDS = String(owner.id);

    await db.execute(sql`
      INSERT INTO tenant_subscriptions
        (tenant_id, plan_code, status, trial_start, trial_end, activated_at, auto_renew)
      VALUES
        (${targetTenant}, 'FULL_PLATFORM_TRIAL', 'TRIAL', now(), now() + interval '30 days', now(), false)
    `);
    await db.execute(sql`
      INSERT INTO business_activation_journeys
        (tenant_id, entry_level, activation_status, trial_started_at, trial_ends_at, created_by, updated_by)
      VALUES
        (${targetTenant}, 'REAL_BUSINESS_ACTIVATION', 'TRIAL_ACTIVE', now(), now() + interval '30 days',
         ${tenantAdmin.id}, ${tenantAdmin.id})
    `);
  });

  afterAll(async () => {
    if (db) {
      await db.execute(sql`DELETE FROM business_onboarding_audit_log WHERE tenant_id IN (${ownerTenant}, ${targetTenant})`);
      await db.execute(sql`DELETE FROM tenant_setup_progress WHERE tenant_id IN (${ownerTenant}, ${targetTenant})`);
      await db.execute(sql`DELETE FROM legal_data_admissions WHERE tenant_id IN (${ownerTenant}, ${targetTenant})`);
      await db.execute(sql`DELETE FROM tenant_subscriptions WHERE tenant_id IN (${ownerTenant}, ${targetTenant})`);
      await db.execute(sql`DELETE FROM tenant_registrations WHERE tenant_id IN (${ownerTenant}, ${targetTenant})`);
      await db.execute(sql`DELETE FROM business_activation_journeys WHERE tenant_id IN (${ownerTenant}, ${targetTenant})`);
      await db.execute(sql`DELETE FROM users WHERE tenant_id IN (${ownerTenant}, ${targetTenant})`);
      await db.execute(sql`DELETE FROM tenants WHERE id IN (${ownerTenant}, ${targetTenant})`);
    }
    if (previousPlatformOwnerIds === undefined) delete process.env.PLATFORM_OWNER_USER_IDS;
    else process.env.PLATFORM_OWNER_USER_IDS = previousPlatformOwnerIds;
  });

  it("accepts a tenant-admin identity submission but keeps it pending", async () => {
    const caller = appRouter.createCaller(makeContext(targetUser()));
    const result = await caller.businessOnboarding.submitBusinessIdentity({
      legalName: "مؤسسة اختبار الاعتماد",
    });
    expect(result.verificationStatus).toBe("PENDING");
    expect(result.realDataAllowed).toBe(false);
  });

  it("denies a normal tenant admin from the platform review surface", async () => {
    const caller = appRouter.createCaller(makeContext(targetUser()));
    await expect(caller.businessOnboarding.platformReviewQueue())
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.businessOnboarding.reviewBusinessIdentity({
      tenantId: targetTenant,
      decision: "VERIFY",
    })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("requires evidence before the platform owner can verify an identity", async () => {
    const caller = appRouter.createCaller(makeContext(ownerUser()));
    await expect(caller.businessOnboarding.reviewBusinessIdentity({
      tenantId: targetTenant,
      decision: "VERIFY",
    } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("lets the platform owner verify the submitted organisation identity", async () => {
    const caller = appRouter.createCaller(makeContext(ownerUser()));
    const queue = await caller.businessOnboarding.platformReviewQueue();
    const pending = queue.find(row => String(row.tenant_id) === targetTenant);
    expect(pending?.verification_status).toBe("PENDING");

    const result = await caller.businessOnboarding.reviewBusinessIdentity({
      tenantId: targetTenant,
      decision: "VERIFY",
      evidenceReference: "TEST-IDENTITY-EVIDENCE",
    });
    expect(result.verificationStatus).toBe("VERIFIED");

    const row = (await database().execute(sql`
      SELECT verification_status, verified_by
      FROM tenant_registrations
      WHERE tenant_id = ${targetTenant}
    `)).rows[0];
    expect(row.verification_status).toBe("VERIFIED");
    expect(String(row.verified_by)).toBe(String(ownerUser().id));
  });

  it("requires evidence before legal data admission approval", async () => {
    const caller = appRouter.createCaller(makeContext(ownerUser()));
    await expect(caller.businessOnboarding.approveLegalDataAdmission({
      tenantId: targetTenant,
      isolationRevision: "ISO-TEST-1",
      privacyNoticeVersion: "PRIVACY-TEST-1",
      dpaVersion: "DPA-TEST-1",
      retentionPolicyVersion: "RETENTION-TEST-1",
      incidentResponseVersion: "IR-TEST-1",
      dataResidencyReviewed: true,
      crossBorderProcessing: false,
    } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("requires explicit policy versions before legal data admission can become approved", async () => {
    const caller = appRouter.createCaller(makeContext(ownerUser()));
    const result = await caller.businessOnboarding.approveLegalDataAdmission({
      tenantId: targetTenant,
      isolationRevision: "ISO-TEST-1",
      privacyNoticeVersion: "PRIVACY-TEST-1",
      dpaVersion: "DPA-TEST-1",
      retentionPolicyVersion: "RETENTION-TEST-1",
      incidentResponseVersion: "IR-TEST-1",
      dataResidencyReviewed: true,
      crossBorderProcessing: false,
      evidenceReference: "TEST-LEGAL-GATE",
    });
    expect(result.allowed).toBe(true);
    expect(result.status).toBe("APPROVED");
    expect(result.reasonCodes).toEqual([]);
  });

  it("lets the platform owner immediately lock an approved admission", async () => {
    const caller = appRouter.createCaller(makeContext(ownerUser()));
    const result = await caller.businessOnboarding.lockLegalDataAdmission({
      tenantId: targetTenant,
      reason: "integration test lock",
    });
    expect(result.allowed).toBe(false);
    expect(result.status).toBe("LOCKED");
    expect(result.reasonCodes).toContain("ADMISSION_LOCKED");
  });
});
