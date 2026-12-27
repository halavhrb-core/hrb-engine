import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { User } from "../../drizzle/schema";

const URL = process.env.DATABASE_URL ?? "";
const d = URL.startsWith("postgres") ? describe : describe.skip;
const TENANT = "external-portal-test";
let db: Awaited<ReturnType<typeof import("../db").getDb>>;
let linkedUserId = 0;
let unlinkedUserId = 0;
let linkedCustomerId = 0;
let otherCustomerId = 0;
let adminId = 0;
let beneficiaryId = 0;

async function adminCaller() {
  const { externalCustomerAccessRouter } = await import("./externalCustomerPortal");
  const context = ctx(adminId);
  context.user.role = "admin";
  return externalCustomerAccessRouter.createCaller(context as never);
}

function ctx(userId: number): { user: User } {
  return {
    user: {
      id: userId,
      openId: `external-portal-${userId}`,
      email: `external-portal-${userId}@acceptance.invalid`,
      name: "External portal synthetic user",
      role: "user",
      tenantId: TENANT,
      status: "active",
    } as User,
  };
}

d("external customer portal — real PostgreSQL isolation", () => {
  beforeAll(async () => {
    const { getDb } = await import("../db");
    db = await getDb();
    if (!db) throw new Error("database unavailable");

    await db.execute(sql`INSERT INTO tenants (id, name, plan, is_active, settings)
      VALUES (${TENANT}, 'External Portal Test', 'full_platform', true, '{"enabledModules":["dashboard","logistics","admin"]}'::jsonb)
      ON CONFLICT (id) DO UPDATE SET is_active = true`);
    const linked = await db.execute(sql`INSERT INTO users (openid, email, role, tenant_id, status)
      VALUES ('external-portal-linked', 'linked@acceptance.invalid', 'user', ${TENANT}, 'active')
      RETURNING id`);
    const unlinked = await db.execute(sql`INSERT INTO users (openid, email, role, tenant_id, status)
      VALUES ('external-portal-unlinked', 'unlinked@acceptance.invalid', 'user', ${TENANT}, 'active')
      RETURNING id`);
    linkedUserId = Number((linked.rows[0] as { id: number }).id);
    unlinkedUserId = Number((unlinked.rows[0] as { id: number }).id);

    const actors = await db.execute(sql`INSERT INTO users (openid, email, role, tenant_id, status)
      VALUES ('external-portal-admin', 'portal-admin@acceptance.invalid', 'admin', ${TENANT}, 'active'),
             ('external-portal-beneficiary', 'portal-beneficiary@acceptance.invalid', 'user', ${TENANT}, 'active')
      RETURNING id, role`);
    adminId = Number(actors.rows.find(r => r.role === "admin")?.id);
    beneficiaryId = Number(actors.rows.find(r => r.role === "user")?.id);
    await db.execute(sql`INSERT INTO tenant_memberships (tenant_id, user_open_id, status)
      VALUES (${TENANT}, 'external-portal-beneficiary', 'active'), (${TENANT}, 'external-portal-admin', 'active')`);

    const linkedCustomer = await db.execute(sql`INSERT INTO customers (name, status, tenant_id)
      VALUES ('Linked external customer', 'active', ${TENANT}) RETURNING id`);
    linkedCustomerId = Number((linkedCustomer.rows[0] as { id: number }).id);
    const otherCustomer = await db.execute(sql`INSERT INTO customers (name, status, tenant_id)
      VALUES ('Other external customer', 'active', ${TENANT}) RETURNING id`);
    otherCustomerId = Number((otherCustomer.rows[0] as { id: number }).id);

    await db.execute(sql`INSERT INTO external_customer_access
      (tenant_id, customer_id, user_id, access_state, granted_by, granted_at, updated_at)
      VALUES (${TENANT}, ${linkedCustomerId}, ${linkedUserId}, 'ACTIVE', ${linkedUserId}, ${Date.now()}, ${Date.now()})`);
    await db.execute(sql`INSERT INTO shipments (trackingnumber, customerid, origin, destination, status, tenant_id)
      VALUES
        ('EXT-LINKED-ONLY', ${linkedCustomerId}, 'Riyadh', 'Jeddah', 'in_transit', ${TENANT}),
        ('EXT-MUST-NOT-LEAK', ${otherCustomerId}, 'Dammam', 'Makkah', 'in_transit', ${TENANT})`);
  });

  afterAll(async () => {
    if (!db) return;
    await db.execute(sql`DELETE FROM external_customer_access WHERE tenant_id = ${TENANT}`);
    await db.execute(sql`DELETE FROM shipments WHERE tenant_id = ${TENANT}`);
    await db.execute(sql`DELETE FROM customers WHERE tenant_id = ${TENANT}`);
    await db.execute(sql`DELETE FROM tenant_memberships WHERE tenant_id = ${TENANT}`);
    await db.execute(sql`DELETE FROM users WHERE tenant_id = ${TENANT}`);
    await db.execute(sql`DELETE FROM tenants WHERE id = ${TENANT}`);
  });

  it("fails closed without an explicit active customer relationship", async () => {
    const { externalCustomerPortalRouter } = await import("./externalCustomerPortal");
    const caller = externalCustomerPortalRouter.createCaller(ctx(unlinkedUserId) as never);
    await expect(caller.listShipments({ page: 1, limit: 20 })).rejects.toThrow(/علاقة مستفيد/);
  });

  it("returns only shipments belonging to the linked customer", async () => {
    const { externalCustomerPortalRouter } = await import("./externalCustomerPortal");
    const caller = externalCustomerPortalRouter.createCaller(ctx(linkedUserId) as never);
    const result = await caller.listShipments({ page: 1, limit: 20 });

    expect(result.total).toBe(1);
    expect(result.data).toHaveLength(1);
    expect(result.data[0]?.trackingNumber).toBe("EXT-LINKED-ONLY");
    expect(result.data.map(row => row.trackingNumber)).not.toContain("EXT-MUST-NOT-LEAK");
  });

  it("rejects self-modification and missing memberships", async () => {
    const caller = await adminCaller();
    await expect(caller.grant({ customerId: linkedCustomerId, userId: adminId }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller.grant({ customerId: linkedCustomerId, userId: unlinkedUserId }))
      .rejects.toMatchObject({ code: "BAD_REQUEST" });
    await db!.execute(sql`INSERT INTO external_customer_access
      (tenant_id, customer_id, user_id, access_state, granted_by)
      VALUES (${TENANT}, ${linkedCustomerId}, ${adminId}, 'ACTIVE', ${adminId})`);
    const self = (await caller.list()).find(row => row.userId === adminId)!;
    await expect(caller.setState({ id: self.id, state: "SUSPENDED", expectedUpdatedAt: self.updatedAt }))
      .rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("serializes competing grants and resumptions and checks version and current membership", async () => {
    const caller = await adminCaller();
    const links = async () => (await caller.list()).filter(row => row.userId === beneficiaryId);
    const grant = (customerId: number) => caller.grant({ customerId, userId: beneficiaryId });
    const grants = await Promise.allSettled([grant(linkedCustomerId), grant(otherCustomerId)]);
    expect(grants.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(grants.find(r => r.status === "rejected")).toMatchObject({ reason: { code: "CONFLICT" } });
    const [first] = await links();
    expect(first.accessState).toBe("ACTIVE");
    const suspend = { id: first.id, state: "SUSPENDED" as const, expectedUpdatedAt: first.updatedAt };
    await expect(caller.setState({ id: first.id, state: "SUSPENDED" } as never))
      .rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller.setState({ ...suspend, expectedUpdatedAt: first.updatedAt - 1 }))
      .rejects.toMatchObject({ code: "NOT_FOUND" });
    const membership = (status: string) => db!.execute(sql`UPDATE tenant_memberships SET status = ${status}
      WHERE tenant_id = ${TENANT} AND user_open_id = 'external-portal-beneficiary'`);
    await membership("suspended");
    await caller.setState(suspend);
    const [paused] = await links();
    expect(paused.updatedAt).toBeGreaterThan(first.updatedAt);
    const resume = { id: paused.id, state: "ACTIVE" as const, expectedUpdatedAt: paused.updatedAt };
    await expect(caller.setState(resume)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await membership("active");
    const second = first.customerId === linkedCustomerId ? otherCustomerId : linkedCustomerId;
    const race = await Promise.allSettled([caller.setState(resume), grant(second)]);
    expect(race.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(race.find(r => r.status === "rejected")).toMatchObject({ reason: { code: "CONFLICT" } });
    const active = (await links()).filter(row => row.accessState === "ACTIVE");
    expect(active).toHaveLength(1);
    await membership("revoked");
    await caller.setState({ id: active[0].id, state: "REVOKED", expectedUpdatedAt: active[0].updatedAt });
    const revoked = (await links()).find(row => row.id === active[0].id)!;
    expect(revoked.accessState).toBe("REVOKED");
    await membership("active");
    await expect(caller.setState({ id: revoked.id, state: "ACTIVE", expectedUpdatedAt: revoked.updatedAt }))
      .rejects.toMatchObject({ code: "NOT_FOUND" });
    await grant(first.customerId);
    const [restored] = (await links()).filter(row => row.accessState === "ACTIVE");
    expect(restored.customerId).toBe(first.customerId);
    await caller.setState({ id: restored.id, state: "SUSPENDED", expectedUpdatedAt: restored.updatedAt });
    const restoredPaused = (await links()).find(row => row.id === restored.id)!;
    await caller.setState({ id: restored.id, state: "ACTIVE", expectedUpdatedAt: restoredPaused.updatedAt });
    expect((await links()).filter(row => row.accessState === "ACTIVE")).toHaveLength(1);
  });
});
