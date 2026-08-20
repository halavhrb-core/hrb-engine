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
      VALUES (${TENANT}, 'External Portal Test', 'full_platform', true, '{"enabledModules":["dashboard","logistics"]}'::jsonb)
      ON CONFLICT (id) DO UPDATE SET is_active = true`);
    const linked = await db.execute(sql`INSERT INTO users (openid, email, role, tenant_id, status)
      VALUES ('external-portal-linked', 'linked@acceptance.invalid', 'user', ${TENANT}, 'active')
      RETURNING id`);
    const unlinked = await db.execute(sql`INSERT INTO users (openid, email, role, tenant_id, status)
      VALUES ('external-portal-unlinked', 'unlinked@acceptance.invalid', 'user', ${TENANT}, 'active')
      RETURNING id`);
    linkedUserId = Number((linked.rows[0] as { id: number }).id);
    unlinkedUserId = Number((unlinked.rows[0] as { id: number }).id);

    const linkedCustomer = await db.execute(sql`INSERT INTO customers (name, status, tenant_id)
      VALUES ('Linked external customer', 'active', ${TENANT}) RETURNING id`);
    linkedCustomerId = Number((linkedCustomer.rows[0] as { id: number }).id);
    const otherCustomer = await db.execute(sql`INSERT INTO customers (name, status, tenant_id)
      VALUES ('Other external customer', 'active', ${TENANT}) RETURNING id`);
    const otherCustomerId = Number((otherCustomer.rows[0] as { id: number }).id);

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
});
