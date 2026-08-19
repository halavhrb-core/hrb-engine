import { createHash } from "node:crypto";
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

function makeUser(id: number, tenantId: string, openId: string, role: "admin" | "user"): User {
  const now = new Date();
  return {
    id,
    openId,
    name: openId,
    email: `${openId}@example.invalid`,
    loginMethod: "integration-test",
    role,
    createdAt: now,
    updatedAt: now,
    lastSignedIn: now,
    tenantId,
    status: "active",
    oauthProvider: null,
    oauthProviderId: null,
  };
}

function hashEntry(
  prevHash: string,
  entry: { action: string; entityType: string; entityId: string | null; userId: string },
): string {
  return createHash("sha256")
    .update(JSON.stringify({ prevHash, ...entry }))
    .digest("hex")
    .slice(0, 64);
}

describeDb("OWNER_REAL_DATA_ADMISSION — live PostgreSQL", () => {
  let db: Database | null = null;
  let owner: User | null = null;
  let otherTenantUser: User | null = null;
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const tenantA = `oadm-a-${suffix}`.slice(0, 63);
  const tenantB = `oadm-b-${suffix}`.slice(0, 63);

  const database = (): Database => {
    if (!db) throw new Error("PostgreSQL fixture is not initialized");
    return db;
  };
  const ownerUser = (): User => {
    if (!owner) throw new Error("Owner fixture is not initialized");
    return owner;
  };
  const secondUser = (): User => {
    if (!otherTenantUser) throw new Error("Second tenant fixture is not initialized");
    return otherTenantUser;
  };

  beforeAll(async () => {
    const maybeDb = await getDb();
    if (!maybeDb) throw new Error("DATABASE_URL is set but PostgreSQL is unavailable");
    db = maybeDb;

    await db.execute(sql`
      INSERT INTO tenants (id, name, plan, is_active)
      VALUES (${tenantA}, 'Owner Admission CI A', 'starter', true),
             (${tenantB}, 'Owner Admission CI B', 'starter', true)
    `);

    const ownerResult = await db.execute(sql`
      INSERT INTO users (openid, name, email, loginmethod, role, tenant_id, status)
      VALUES (${`owner-${suffix}`}, 'Owner Admission CI', ${`owner-${suffix}@example.invalid`},
              'integration-test', 'admin', ${tenantA}, 'active')
      RETURNING id
    `);
    const otherResult = await db.execute(sql`
      INSERT INTO users (openid, name, email, loginmethod, role, tenant_id, status)
      VALUES (${`other-${suffix}`}, 'Other Tenant CI', ${`other-${suffix}@example.invalid`},
              'integration-test', 'user', ${tenantB}, 'active')
      RETURNING id
    `);

    const ownerId = Number((ownerResult.rows[0] as { id: number }).id);
    const otherId = Number((otherResult.rows[0] as { id: number }).id);
    owner = makeUser(ownerId, tenantA, `owner-${suffix}`, "admin");
    otherTenantUser = makeUser(otherId, tenantB, `other-${suffix}`, "user");
    process.env.PLATFORM_OWNER_USER_IDS = String(ownerId);
  });

  afterAll(async () => {
    if (db) {
      await db.execute(sql`DELETE FROM owner_onboarding_drafts WHERE tenant_id IN (${tenantA}, ${tenantB})`);
      await db.execute(sql`DELETE FROM owner_data_admissions WHERE tenant_id IN (${tenantA}, ${tenantB})`);
      // audit_trail is intentionally append-only in PostgreSQL. Test cleanup must
      // not bypass or weaken that invariant merely to leave a pristine fixture.
      // The canonical deploy suite runs on a disposable cloned database that is
      // dropped after the test run; local persistent test DBs retain these uniquely
      // suffixed evidence rows exactly as production would retain audit evidence.
      await db.execute(sql`DELETE FROM users WHERE id IN (${owner?.id ?? -1}, ${otherTenantUser?.id ?? -1})`);
      await db.execute(sql`DELETE FROM tenants WHERE id IN (${tenantA}, ${tenantB})`);
    }
    if (previousPlatformOwnerIds === undefined) delete process.env.PLATFORM_OWNER_USER_IDS;
    else process.env.PLATFORM_OWNER_USER_IDS = previousPlatformOwnerIds;
  });

  it("fails closed before owner-data admission is granted", async () => {
    const caller = appRouter.createCaller(makeContext(ownerUser()));
    const status = await caller.ownerAdmission.status();
    expect(status.active).toBe(false);
    await expect(caller.ownerAdmission.loadDraft({ sectionKey: "business_profile" }))
      .rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("lets only the platform owner grant the current identity and records the grant", async () => {
    const caller = appRouter.createCaller(makeContext(ownerUser()));
    const granted = await caller.ownerAdmission.grantSelf({ ttlHours: 2 });
    expect(granted.active).toBe(true);
    expect(granted.purposes).toEqual(expect.arrayContaining([
      "owner.data.read",
      "owner.data.write",
      "owner.data.submit",
    ]));
    const status = await caller.ownerAdmission.status();
    expect(status.active).toBe(true);
  });

  it("ignores an injected body tenantId and persists under the server-verified tenant", async () => {
    const currentOwner = ownerUser();
    const caller = appRouter.createCaller(makeContext(currentOwner));
    const saved = await caller.ownerAdmission.saveDraft({
      sectionKey: "business_profile",
      payload: { legalNameAr: "مؤسسة اختبار العزل" },
      tenantId: tenantB,
    } as never);

    expect(saved.tenantId).toBe(tenantA);
    expect(saved.actorId).toBe(currentOwner.id);
    expect(saved.version).toBe(1);
  });

  it("keeps the same section invisible across tenants even after the second user is admitted", async () => {
    const currentOwner = ownerUser();
    const currentOther = secondUser();
    const ownerCaller = appRouter.createCaller(makeContext(currentOwner));
    await ownerCaller.ownerAdmission.grantUser({
      tenantId: tenantB,
      userId: currentOther.id,
      ttlHours: 2,
    });

    const otherCaller = appRouter.createCaller(makeContext(currentOther));
    const otherDraft = await otherCaller.ownerAdmission.loadDraft({ sectionKey: "business_profile" });
    expect(otherDraft).toBeNull();

    const ownDraft = await ownerCaller.ownerAdmission.loadDraft({ sectionKey: "business_profile" });
    expect(ownDraft?.payload).toMatchObject({ legalNameAr: "مؤسسة اختبار العزل" });
  });

  it("enforces optimistic versioning and locks a submitted section", async () => {
    const caller = appRouter.createCaller(makeContext(ownerUser()));
    const v1 = await caller.ownerAdmission.loadDraft({ sectionKey: "business_profile" });
    expect(v1?.version).toBe(1);

    const v2 = await caller.ownerAdmission.saveDraft({
      sectionKey: "business_profile",
      payload: { legalNameAr: "مؤسسة اختبار العزل — تحديث" },
      expectedVersion: 1,
    });
    expect(v2.version).toBe(2);

    await expect(caller.ownerAdmission.saveDraft({
      sectionKey: "business_profile",
      payload: { legalNameAr: "نسخة قديمة" },
      expectedVersion: 1,
    })).rejects.toMatchObject({ code: "CONFLICT" });

    const submitted = await caller.ownerAdmission.submitDraft({
      sectionKey: "business_profile",
      version: 2,
    });
    expect(submitted.submittedAt).toBeTruthy();

    await expect(caller.ownerAdmission.saveDraft({
      sectionKey: "business_profile",
      payload: { legalNameAr: "تعديل بعد الإرسال" },
      expectedVersion: 2,
    })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
  });

  it("writes a canonical tamper-evident audit chain for owner-admission events", async () => {
    const result = await database().execute(sql`
      SELECT action, entity_type, entity_id, actor_id, hash_chain
        FROM audit_trail
       WHERE tenant_id = ${tenantA}
       ORDER BY id ASC
    `);
    const rows = result.rows as Array<{
      action: string;
      entity_type: string;
      entity_id: string | null;
      actor_id: string;
      hash_chain: string | null;
    }>;
    expect(rows.length).toBeGreaterThanOrEqual(5);

    let prevHash = "0".repeat(64);
    for (const row of rows) {
      expect(row.hash_chain).toBe(hashEntry(prevHash, {
        action: row.action,
        entityType: row.entity_type,
        entityId: row.entity_id,
        userId: row.actor_id,
      }));
      prevHash = row.hash_chain!;
    }
  });
});
