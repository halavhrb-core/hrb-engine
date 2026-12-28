import { INDIVIDUAL_TERMS_VERSION } from "@shared/individualAccount";
import { TRIAL_TERMS_VERSION } from "@shared/trialTerms";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { provisionVerifiedSubscriber, SubscriberProvisioningError } from "./_core/subscriberProvisioning";

vi.mock("./auth/auditRecorder", () => ({ recordAuditEvent: vi.fn(async () => undefined) }));
const databaseUrl = process.env.DATABASE_URL;
const suite = databaseUrl ? describe : describe.skip;
const pool = new pg.Pool({ connectionString: databaseUrl });
const prefix = `subscriber-audit-${randomUUID()}`;

suite("verified new subscriber durable acceptance", () => {
  beforeAll(() => {
    if (!/test|verify|acceptance|e2e/.test(new URL(databaseUrl!).pathname.toLowerCase())) {
      throw new Error("DISPOSABLE_DATABASE_REQUIRED");
    }
  });
  afterAll(async () => { await pool.end(); });

  it("creates an isolated owner, membership, thirty-day trial and onboarding audit without admitting real data", async () => {
    const account = await provisionVerifiedSubscriber({ email: `${prefix}@example.invalid`, ownerName: "Synthetic Owner", businessName: prefix, provider: "email_otp", trialAcceptance: { accepted: true, version: TRIAL_TERMS_VERSION, acceptedAt: new Date().toISOString() } });
    expect(account).toMatchObject({ role: "admin", redirectTo: "/activation", trialDays: 30, autoRenew: false, paymentMethodCollected: false });
    const row = (await pool.query(`SELECT u.tenant_id,m.tenant_role,s.status AS subscription_status,s.auto_renew,
      extract(epoch FROM (s.trial_end-s.trial_start))/86400 AS trial_days,
      a.status AS admission_status,j.activation_status,
      (SELECT count(*)::int FROM business_onboarding_audit_log l WHERE l.tenant_id=u.tenant_id AND l.action='VERIFIED_SUBSCRIPTION_CREATED') AS audit_count
      FROM users u JOIN tenant_memberships m ON m.user_open_id=u.openid AND m.tenant_id=u.tenant_id
      JOIN tenant_subscriptions s ON s.tenant_id=u.tenant_id
      JOIN legal_data_admissions a ON a.tenant_id=u.tenant_id
      JOIN business_activation_journeys j ON j.tenant_id=u.tenant_id WHERE u.id=$1`, [account.userId])).rows[0];
    expect(row).toMatchObject({ tenant_id: account.tenantId, tenant_role: "owner", subscription_status: "TRIAL", auto_renew: false, admission_status: "LOCKED", activation_status: "TRIAL_ACTIVE", audit_count: 1 });
    expect(Number(row.trial_days)).toBe(30);
  });

  it("keeps independent professionals isolated from other tenants and legal admissions", async () => {
    const account = await provisionVerifiedSubscriber({
      email: prefix + "-person@example.invalid", ownerName: "هند", businessName: "ignored",
      provider: "microsoft", providerId: prefix, trialAcceptance: { accepted: true,
        version: INDIVIDUAL_TERMS_VERSION, acceptedAt: new Date().toISOString(),
        accountType: "individual", profession: "supervisor" },
    });
    const rows = (await pool.query(`SELECT t.name, t.settings->'profile' AS profile, m.tenant_id, a.status
      FROM tenant_memberships m JOIN tenants t ON t.id=m.tenant_id
      JOIN legal_data_admissions a ON a.tenant_id=t.id WHERE m.user_open_id=$1`, [account.openId])).rows;
    expect(rows).toEqual([{ name: "مساحة شخصية · مشرف", profile: { accountType: "individual", profession: "supervisor" },
      tenant_id: account.tenantId, status: "LOCKED" }]);
    expect(account.redirectTo).toBe("/subscriber");
    expect(account.tenantId).not.toBe("platform");
  });

  it("creates only one institution when the same verified email arrives concurrently", async () => {
    const email = `${prefix}-race@example.invalid`;
    const input = { email, ownerName: "Synthetic Owner", businessName: `${prefix}-race`, provider: "email_otp" as const, trialAcceptance: { accepted: true, version: TRIAL_TERMS_VERSION, acceptedAt: new Date().toISOString() } as const };
    const outcomes = await Promise.allSettled(Array.from({ length: 4 }, () => provisionVerifiedSubscriber(input)));
    expect(outcomes.filter(outcome => outcome.status === "fulfilled")).toHaveLength(1);
    for (const outcome of outcomes) if (outcome.status === "rejected") {
      expect(outcome.reason).toBeInstanceOf(SubscriberProvisioningError);
      expect(outcome.reason.code).toBe("ACCOUNT_ALREADY_EXISTS");
    }
    const count = (await pool.query("SELECT count(*)::int AS count FROM tenants WHERE name=$1", [input.businessName])).rows[0].count;
    expect(count).toBe(1);
  });
});
