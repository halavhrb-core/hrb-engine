import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL ?? "";
const suite = url.startsWith("postgres") ? describe : describe.skip;
const TENANT = `identity-${randomUUID().slice(0, 8)}`;
const OPEN_ID = `identity-owner-${randomUUID()}`;
const RAW_CR = "1010998877";

let db: NonNullable<Awaited<ReturnType<typeof import("./db").getDb>>>;
let userId = 0;
let caller: ReturnType<
  typeof import("./routers/businessOnboarding").businessOnboardingRouter.createCaller
>;

const context = () =>
  ({
    user: {
      id: userId,
      tenantId: TENANT,
      role: "admin",
      tenantRole: "owner",
      status: "active",
      openId: OPEN_ID,
    },
  }) as never;

suite("business identity submission — pending verification boundary", () => {
  beforeAll(async () => {
    if (!/test|verify|acceptance/.test(new URL(url).pathname)) {
      throw new Error("Disposable database required");
    }
    const { getDb } = await import("./db");
    db = (await getDb())!;

    await db.execute(sql`
      INSERT INTO tenants(id,name,plan,is_active,settings)
      VALUES(${TENANT},'Identity Test Tenant','full_platform',true,'{}'::jsonb)
    `);
    const user = await db.execute(sql`
      INSERT INTO users(openid,name,loginmethod,role,tenant_id,status)
      VALUES(${OPEN_ID},'Identity Owner','test','admin',${TENANT},'active')
      RETURNING id
    `);
    userId = Number(user.rows[0].id);

    const { businessOnboardingRouter } = await import("./routers/businessOnboarding");
    caller = businessOnboardingRouter.createCaller(context());
  });

  afterAll(async () => {
    if (!db) return;
    await db.execute(sql`DELETE FROM business_onboarding_audit_log WHERE tenant_id=${TENANT}`);
    await db.execute(sql`DELETE FROM tenant_setup_progress WHERE tenant_id=${TENANT}`);
    await db.execute(sql`DELETE FROM legal_data_admissions WHERE tenant_id=${TENANT}`);
    await db.execute(sql`DELETE FROM tenant_registrations WHERE tenant_id=${TENANT}`);
    await db.execute(sql`DELETE FROM users WHERE tenant_id=${TENANT}`);
    await db.execute(sql`DELETE FROM tenants WHERE id=${TENANT}`);
  });

  it("stores legal identity as PENDING, hashes CR, and keeps real-data gate locked", async () => {
    const result = await caller.submitBusinessIdentity({
      legalName: "مؤسسة اختبار الهوية",
      commercialRegistration: RAW_CR,
    });

    expect(result.verificationStatus).toBe("PENDING");
    expect(result.commercialRegistrationOnFile).toBe(true);
    expect(result.realDataAllowed).toBe(false);

    const registration = await db.execute(sql`
      SELECT legal_name, commercial_registration_hash, verification_status, evidence::text AS evidence
      FROM tenant_registrations
      WHERE tenant_id=${TENANT}
    `);
    const row = registration.rows[0] as Record<string, unknown>;
    expect(row.legal_name).toBe("مؤسسة اختبار الهوية");
    expect(row.verification_status).toBe("PENDING");
    expect(row.commercial_registration_hash).toBe(
      createHash("sha256").update(RAW_CR).digest("hex"),
    );
    expect(String(row.evidence)).not.toContain(RAW_CR);

    const admission = await db.execute(sql`
      SELECT status FROM legal_data_admissions WHERE tenant_id=${TENANT}
    `);
    expect(admission.rows[0].status).toBe("LOCKED");

    const progress = await db.execute(sql`
      SELECT state, summary
      FROM tenant_setup_progress
      WHERE tenant_id=${TENANT} AND step_code='BUSINESS_IDENTITY'
    `);
    expect(progress.rows[0].state).toBe("DISCOVERED");
    expect(progress.rows[0].summary).toMatchObject({
      legalNameOnFile: true,
      commercialRegistrationOnFile: true,
      verificationStatus: "PENDING",
    });

    const audit = await db.execute(sql`
      SELECT count(*)::int AS count, detail::text AS detail
      FROM business_onboarding_audit_log
      WHERE tenant_id=${TENANT} AND action='BUSINESS_IDENTITY_SUBMITTED'
      GROUP BY detail
    `);
    expect(audit.rows[0].count).toBe(1);
    expect(String(audit.rows[0].detail)).not.toContain(RAW_CR);
  });

  it("cannot silently rewrite an identity after it becomes verified", async () => {
    await db.execute(sql`
      UPDATE tenant_registrations
      SET verification_status='VERIFIED', verified_at=now(), verified_by='test-verifier'
      WHERE tenant_id=${TENANT}
    `);

    await expect(
      caller.submitBusinessIdentity({
        legalName: "اسم لا يجب اعتماده",
        commercialRegistration: "9999999999",
      }),
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });

    const registration = await db.execute(sql`
      SELECT legal_name, verification_status
      FROM tenant_registrations
      WHERE tenant_id=${TENANT}
    `);
    expect(registration.rows[0].legal_name).toBe("مؤسسة اختبار الهوية");
    expect(registration.rows[0].verification_status).toBe("VERIFIED");
  });
});
