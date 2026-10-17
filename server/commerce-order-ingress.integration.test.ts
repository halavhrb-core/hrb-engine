import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "./db";
import { commerceOrderIngressRouter } from "./routers/commerceOrderIngress";

const databaseUrl = process.env.DATABASE_URL ?? "";
const suite = databaseUrl.startsWith("postgres") ? describe : describe.skip;

suite("synthetic commerce order inbox", () => {
  const suffix = randomUUID().slice(0, 8);
  const tenantId = `commerce-it-${suffix}`;
  const openId = `commerce-owner-${suffix}`;
  let userId = 0;
  let connectionId = 0;
  let caller: ReturnType<typeof commerceOrderIngressRouter.createCaller>;

  beforeAll(async () => {
    if (!/test|verify|acceptance/.test(new URL(databaseUrl).pathname)) throw new Error("Disposable database required");
    const db = await getDb();
    if (!db) throw new Error("Disposable PostgreSQL unavailable");
    await db.execute(sql`INSERT INTO tenants(id,name,plan,is_active) VALUES (${tenantId},'Commerce Integration','starter',true)`);
    const user = await db.execute(sql`
      INSERT INTO users(openid,name,loginmethod,role,tenant_id,status)
      VALUES (${openId},'Commerce Owner','integration-test','admin',${tenantId},'active') RETURNING id
    `);
    userId = Number(user.rows[0].id);
    await db.execute(sql`
      INSERT INTO tenant_memberships(user_open_id,tenant_id,tenant_role,status)
      VALUES (${openId},${tenantId},'owner','active')
    `);
    const connection = await db.execute(sql`
      INSERT INTO integration_registry
        (tenant_id,name,integration_type,status,config,last_checked_at,last_check_result,is_enabled)
      VALUES (${tenantId},'Salla synthetic','salla','AUTH_VERIFIED','{}'::jsonb,now(),'AUTH_OK_NO_SYNC',false)
      RETURNING id
    `);
    connectionId = Number(connection.rows[0].id);
    caller = commerceOrderIngressRouter.createCaller({
      user: { id: userId, openId, tenantId, tenantRole: "owner", role: "admin", status: "active" },
    } as never);
  });

  function order(externalEventId: string, externalOrderId: string, unitPrice = 25) {
    return {
      synthetic: true as const,
      connectionId,
      provider: "SALLA" as const,
      contractVersion: "commerce.order.v1" as const,
      externalEventId,
      externalOrderId,
      occurredAt: new Date().toISOString(),
      currency: "SAR",
      branchRef: "BRANCH-SYNTHETIC",
      lines: [{ sku: `SKU-${externalOrderId}`, quantity: 2, unitPrice }],
    };
  }

  it("deduplicates one repeated event and rejects payload reuse", async () => {
    const eventId = `evt-${suffix}`;
    const input = order(eventId, `order-${suffix}`);
    const [first, replay] = await Promise.all([
      caller.stageSyntheticOrder(input),
      caller.stageSyntheticOrder(input),
    ]);
    expect(new Set([first.orderId, replay.orderId]).size).toBe(1);
    expect([first.deduplicated, replay.deduplicated].sort()).toEqual([false, true]);
    await expect(caller.stageSyntheticOrder(order(eventId, `order-${suffix}`, 26))).rejects.toMatchObject({ message: "COMMERCE_EVENT_REUSED_WITH_DIFFERENT_PAYLOAD" });
  });

  it("keeps two concurrent orders and all financial effects pending", async () => {
    const [a, b] = await Promise.all([
      caller.stageSyntheticOrder(order(`evt-a-${suffix}`, `order-a-${suffix}`)),
      caller.stageSyntheticOrder(order(`evt-b-${suffix}`, `order-b-${suffix}`)),
    ]);
    for (const result of [a, b]) {
      expect(result).toMatchObject({
        state: "PENDING_REVIEW",
        inventoryState: "PENDING_REVIEW",
        accountingState: "PENDING_REVIEW",
        paymentState: "NOT_REQUESTED",
        providerSyncVerified: false,
        liveWebhookAccepted: false,
      });
    }
    const db = (await getDb())!;
    const stored = await db.execute(sql`
      SELECT count(*)::int AS count FROM retail_commerce_orders
      WHERE tenant_id=${tenantId} AND external_order_id IN (${`order-a-${suffix}`},${`order-b-${suffix}`})
    `);
    expect(Number(stored.rows[0].count)).toBe(2);
  });
});
