import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { User } from "../drizzle/schema";
import type { TrpcContext } from "./_core/context";
import { attachTenantMembership, type AuthenticatedTenantUser } from "./_core/tenantMembership";
import { getDb } from "./db";
import { appRouter } from "./routers";

const describeDb = process.env.DATABASE_URL ? describe : describe.skip;
type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;

function context(user: AuthenticatedTenantUser): TrpcContext {
  return {
    user,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: () => undefined } as unknown as TrpcContext["res"],
  };
}

function storedUser(
  id: number,
  openId: string,
  role: "admin" | "user",
): User {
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
    // The stored user column defaults to the deliberately unusable legacy value;
    // attachTenantMembership must replace it from the active server-side row.
    tenantId: "default",
    status: "active",
    oauthProvider: null,
    oauthProviderId: null,
  };
}

describeDb("TENANT_A_B_ISOLATION — live PostgreSQL", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const tenantA = `tis-a-${suffix}`.slice(0, 63);
  const tenantB = `tis-b-${suffix}`.slice(0, 63);
  const openIdA = `tis-admin-a-${suffix}`;
  const openIdB = `tis-admin-b-${suffix}`;
  const openIdMember = `tis-member-a-${suffix}`;
  let db: Database | null = null;
  let adminA: AuthenticatedTenantUser | null = null;
  let adminB: AuthenticatedTenantUser | null = null;
  let memberA: AuthenticatedTenantUser | null = null;
  let vehicleAId = 0;
  let vehicleBId = 0;

  const database = (): Database => {
    if (!db) throw new Error("PostgreSQL fixture is not initialized");
    return db;
  };
  const actorA = (): AuthenticatedTenantUser => {
    if (!adminA) throw new Error("Tenant A admin is not initialized");
    return adminA;
  };
  const actorB = (): AuthenticatedTenantUser => {
    if (!adminB) throw new Error("Tenant B admin is not initialized");
    return adminB;
  };
  const ordinaryMemberA = (): AuthenticatedTenantUser => {
    if (!memberA) throw new Error("Tenant A member is not initialized");
    return memberA;
  };

  beforeAll(async () => {
    const resolved = await getDb();
    if (!resolved) throw new Error("DATABASE_URL is set but PostgreSQL is unavailable");
    db = resolved;

    await database().execute(sql`
      INSERT INTO tenants (id, name, plan, is_active, settings)
      VALUES
        (${tenantA}, 'Tenant Isolation Synthetic A', 'starter', true,
          '{"enabledModules":["logistics"]}'::jsonb),
        (${tenantB}, 'Tenant Isolation Synthetic B', 'starter', true,
          '{"enabledModules":["logistics"]}'::jsonb)
    `);

    const insertedUsers = await database().execute(sql`
      INSERT INTO users (openid, name, email, loginmethod, role, status)
      VALUES
        (${openIdA}, 'Tenant A Admin', ${`${openIdA}@example.invalid`}, 'integration-test', 'admin', 'active'),
        (${openIdB}, 'Tenant B Admin', ${`${openIdB}@example.invalid`}, 'integration-test', 'admin', 'active'),
        (${openIdMember}, 'Tenant A Member', ${`${openIdMember}@example.invalid`}, 'integration-test', 'user', 'active')
      RETURNING id, openid, role
    `);
    const ids = new Map(
      (insertedUsers.rows as Array<{ id: number; openid: string; role: "admin" | "user" }>)
        .map(row => [row.openid, row]),
    );

    await database().execute(sql`
      INSERT INTO tenant_memberships (user_open_id, tenant_id, tenant_role, status)
      VALUES
        (${openIdA}, ${tenantA}, 'owner', 'active'),
        (${openIdB}, ${tenantB}, 'owner', 'active'),
        (${openIdMember}, ${tenantA}, 'member', 'active')
    `);

    const rowA = ids.get(openIdA)!;
    const rowB = ids.get(openIdB)!;
    const rowMember = ids.get(openIdMember)!;
    adminA = await attachTenantMembership(storedUser(Number(rowA.id), openIdA, "admin"));
    adminB = await attachTenantMembership(storedUser(Number(rowB.id), openIdB, "admin"));
    memberA = await attachTenantMembership(storedUser(Number(rowMember.id), openIdMember, "user"));

    expect(adminA.tenantId).toBe(tenantA);
    expect(adminB.tenantId).toBe(tenantB);
    expect(memberA.tenantId).toBe(tenantA);
  });

  afterAll(async () => {
    if (!db) return;
    await database().execute(sql`DELETE FROM vehicles WHERE tenant_id IN (${tenantA}, ${tenantB})`);
    await database().execute(sql`DELETE FROM tenant_memberships WHERE user_open_id IN (${openIdA}, ${openIdB}, ${openIdMember})`);
    await database().execute(sql`DELETE FROM users WHERE openid IN (${openIdA}, ${openIdB}, ${openIdMember})`);
    await database().execute(sql`DELETE FROM tenants WHERE id IN (${tenantA}, ${tenantB})`);
  });

  it("creates one real row per tenant and isolates list/get/aggregate reads", async () => {
    const a = appRouter.createCaller(context(actorA()));
    const b = appRouter.createCaller(context(actorB()));
    const createdA = await a.vehicles.create({
      plateNumber: `TISA-${suffix}`.slice(0, 20),
      vehicleType: "truck",
      model: "tenant-a-model",
    });
    const createdB = await b.vehicles.create({
      plateNumber: `TISB-${suffix}`.slice(0, 20),
      vehicleType: "van",
      model: "tenant-b-model",
    });
    vehicleAId = createdA.id;
    vehicleBId = createdB.id;

    const [listA, listB, crossAFromB, crossBFromA, statsA, statsB] = await Promise.all([
      a.vehicles.list({ page: 1, limit: 20, search: "", status: "" }),
      b.vehicles.list({ page: 1, limit: 20, search: "", status: "" }),
      b.vehicles.get({ id: vehicleAId }),
      a.vehicles.get({ id: vehicleBId }),
      a.vehicles.stats(),
      b.vehicles.stats(),
    ]);
    expect(listA.data.map(row => row.id)).toContain(vehicleAId);
    expect(listA.data.map(row => row.id)).not.toContain(vehicleBId);
    expect(listB.data.map(row => row.id)).toContain(vehicleBId);
    expect(listB.data.map(row => row.id)).not.toContain(vehicleAId);
    expect(crossAFromB).toBeNull();
    expect(crossBFromA).toBeNull();
    expect(statsA.total).toBe(listA.total);
    expect(statsB.total).toBe(listB.total);
  });

  it("turns cross-tenant update/delete attempts into no-ops", async () => {
    const a = appRouter.createCaller(context(actorA()));
    const b = appRouter.createCaller(context(actorB()));
    await b.vehicles.update({ id: vehicleAId, model: "cross-tenant-write" });
    await b.vehicles.delete({ id: vehicleAId });

    const stillOwnedByA = await a.vehicles.get({ id: vehicleAId });
    expect(stillOwnedByA).toMatchObject({
      id: vehicleAId,
      tenantId: tenantA,
      model: "tenant-a-model",
      status: "active",
    });
  });

  it("rejects an ordinary member at the tenant-admin delete boundary", async () => {
    const member = appRouter.createCaller(context(ordinaryMemberA()));
    await expect(member.vehicles.delete({ id: vehicleAId }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("preserves tenant ownership during concurrent own-tenant and cross-tenant mutations", async () => {
    const a = appRouter.createCaller(context(actorA()));
    const b = appRouter.createCaller(context(actorB()));
    await Promise.all([
      a.vehicles.update({ id: vehicleAId, model: "tenant-a-concurrent-winner" }),
      b.vehicles.update({ id: vehicleAId, model: "tenant-b-cross-tenant-loser" }),
      a.vehicles.update({ id: vehicleBId, model: "tenant-a-cross-tenant-loser" }),
      b.vehicles.update({ id: vehicleBId, model: "tenant-b-concurrent-winner" }),
    ]);

    await expect(a.vehicles.get({ id: vehicleAId })).resolves.toMatchObject({
      tenantId: tenantA,
      model: "tenant-a-concurrent-winner",
    });
    await expect(b.vehicles.get({ id: vehicleBId })).resolves.toMatchObject({
      tenantId: tenantB,
      model: "tenant-b-concurrent-winner",
    });
  });

  it("allows the owning tenant admin to complete the delete lifecycle", async () => {
    const a = appRouter.createCaller(context(actorA()));
    await a.vehicles.delete({ id: vehicleAId });
    await expect(a.vehicles.get({ id: vehicleAId })).resolves.toMatchObject({
      tenantId: tenantA,
      status: "decommissioned",
    });
  });
});
