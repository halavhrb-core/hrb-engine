import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  deadLetterQueue,
  ilmEvents,
  sensitiveDataAudit,
  systemContracts,
} from "../drizzle/schema";
import type { User } from "../drizzle/schema";

const DB_URL = process.env.DATABASE_URL ?? "";
const d = DB_URL.startsWith("postgres") ? describe : describe.skip;
const TENANT_A = "system-admin-iso-a";
const TENANT_B = "system-admin-iso-b";
const SHARED_CONTRACT = "shared-local-contract";

function callerFor(tenantId: string, role: "admin" | "user" = "admin") {
  return {
    user: {
      id: tenantId === TENANT_A ? 9_301 : 9_302,
      openId: `system-admin-test:${tenantId}`,
      role,
      tenantId,
      status: "active",
    } as User,
  };
}

let db: NonNullable<Awaited<ReturnType<typeof import("./db").getDb>>>;
let tenantBDlqId = 0;

d("system-admin routes enforce tenant isolation against PostgreSQL", () => {
  beforeAll(async () => {
    const { getDb } = await import("./db");
    const connected = await getDb();
    if (!connected) throw new Error("database unavailable");
    db = connected;

    await db.execute(
      sql`DELETE FROM sensitive_data_audit WHERE tenantid IN (${TENANT_A}, ${TENANT_B})`,
    );
    await db.execute(
      sql`DELETE FROM ilm_events WHERE tenantid IN (${TENANT_A}, ${TENANT_B})`,
    );
    await db.execute(
      sql`DELETE FROM dead_letter_queue WHERE tenantid IN (${TENANT_A}, ${TENANT_B})`,
    );
    await db.execute(
      sql`DELETE FROM system_contracts WHERE tenantid IN (${TENANT_A}, ${TENANT_B})`,
    );
    for (const tenantId of [TENANT_A, TENANT_B]) {
      await db.execute(sql`
        INSERT INTO tenants (id, name, plan, is_active)
        VALUES (${tenantId}, ${tenantId}, 'full_platform', true)
        ON CONFLICT (id) DO UPDATE SET is_active = true
      `);
      await db.insert(ilmEvents).values({
        tenantId,
        eventType: "archive",
        entityType: "synthetic-record",
        entityId: `record:${tenantId}`,
        toState: "archived",
        triggeredBy: `system-admin-test:${tenantId}`,
      });
      await db.insert(sensitiveDataAudit).values({
        tenantId,
        fieldPath: `synthetic.${tenantId}`,
        classification: "PII",
        accessedBy: `system-admin-test:${tenantId}`,
        accessType: "READ",
      });
      const [dlq] = await db
        .insert(deadLetterQueue)
        .values({
          tenantId,
          messageId: `system-admin-test:${tenantId}`,
          queue: "synthetic.isolation",
          status: "pending",
        })
        .returning({ id: deadLetterQueue.id });
      if (tenantId === TENANT_B) tenantBDlqId = dlq.id;
      await db.insert(systemContracts).values({
        tenantId,
        contractId: SHARED_CONTRACT,
        provider: "synthetic-provider",
        consumer: "synthetic-consumer",
        status: "DRAFT",
      });
    }
  }, 60_000);

  afterAll(async () => {
    if (!db) return;
    await db.execute(
      sql`DELETE FROM sensitive_data_audit WHERE tenantid IN (${TENANT_A}, ${TENANT_B})`,
    );
    await db.execute(
      sql`DELETE FROM ilm_events WHERE tenantid IN (${TENANT_A}, ${TENANT_B})`,
    );
    await db.execute(
      sql`DELETE FROM dead_letter_queue WHERE tenantid IN (${TENANT_A}, ${TENANT_B})`,
    );
    await db.execute(
      sql`DELETE FROM system_contracts WHERE tenantid IN (${TENANT_A}, ${TENANT_B})`,
    );
    await db.execute(
      sql`DELETE FROM tenants WHERE id IN (${TENANT_A}, ${TENANT_B})`,
    );
  }, 60_000);

  it("lists only the caller tenant across ILM, DLQ, audit, contracts, and diagnostics", async () => {
    const { appRouter } = await import("./routers");
    for (const tenantId of [TENANT_A, TENANT_B]) {
      const caller = appRouter.createCaller(callerFor(tenantId) as never);
      const [ilm, dlq, audit, contracts, context, reliability, security] =
        await Promise.all([
          caller.ilm.list(),
          caller.dlq.list(),
          caller.sensitiveData.list(),
          caller.contracts.list(),
          caller.contextMap.get(),
          caller.reliability.status(),
          caller.security.status(),
        ]);
      expect(ilm.events).toHaveLength(1);
      expect(ilm.events.every((row) => row.tenantId === tenantId)).toBe(true);
      expect(dlq.messages).toHaveLength(1);
      expect(dlq.messages.every((row) => row.tenantId === tenantId)).toBe(true);
      expect(audit.records).toHaveLength(1);
      expect(audit.records.every((row) => row.tenantId === tenantId)).toBe(
        true,
      );
      expect(contracts.contracts).toHaveLength(1);
      expect(
        contracts.contracts.every((row) => row.tenantId === tenantId),
      ).toBe(true);
      expect(context.bridges).toHaveLength(1);
      expect(reliability.dst.failures).toBe(1);
      expect(reliability.chaos.ilmEvents).toBe(1);
      expect(
        security.recentAudit.every((row) => row.tenantId === tenantId),
      ).toBe(true);
    }
  });

  it("rejects a cross-tenant mutation by foreign id and leaves the target unchanged", async () => {
    const { appRouter } = await import("./routers");
    const callerA = appRouter.createCaller(callerFor(TENANT_A) as never);
    await expect(callerA.dlq.retry({ id: tenantBDlqId })).rejects.toMatchObject(
      { code: "NOT_FOUND" },
    );

    const [target] = await db
      .select({ status: deadLetterQueue.status })
      .from(deadLetterQueue)
      .where(
        and(
          eq(deadLetterQueue.id, tenantBDlqId),
          eq(deadLetterQueue.tenantId, TENANT_B),
        ),
      );
    expect(target.status).toBe("pending");
  });

  it("writes the authenticated tenant and never overwrites a colliding tenant contract", async () => {
    const { appRouter } = await import("./routers");
    const callerA = appRouter.createCaller(callerFor(TENANT_A) as never);
    await callerA.ilm.create({
      eventType: "retain",
      entityType: "synthetic-record",
      entityId: "record:a-2",
      toState: "retained",
    });
    await callerA.sensitiveData.log({
      fieldPath: "synthetic.a-2",
      classification: "CONFIDENTIAL",
      accessType: "WRITE",
    });
    await callerA.contracts.create({
      contractId: SHARED_CONTRACT,
      provider: "synthetic-provider",
      consumer: "synthetic-consumer",
      version: "2.0.0",
      status: "ACTIVE",
    });

    const rows = await db
      .select({
        tenantId: systemContracts.tenantId,
        version: systemContracts.version,
        status: systemContracts.status,
      })
      .from(systemContracts)
      .where(eq(systemContracts.contractId, SHARED_CONTRACT));
    expect(rows).toEqual(
      expect.arrayContaining([
        { tenantId: TENANT_A, version: "2.0.0", status: "ACTIVE" },
        { tenantId: TENANT_B, version: "1.0.0", status: "DRAFT" },
      ]),
    );
    expect(rows).toHaveLength(2);

    const [aIlmCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(ilmEvents)
      .where(eq(ilmEvents.tenantId, TENANT_A));
    const [bIlmCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(ilmEvents)
      .where(eq(ilmEvents.tenantId, TENANT_B));
    expect(Number(aIlmCount.count)).toBe(2);
    expect(Number(bIlmCount.count)).toBe(1);
  });

  it("keeps tenant administration unavailable to a non-admin role", async () => {
    const { appRouter } = await import("./routers");
    const member = appRouter.createCaller(callerFor(TENANT_A, "user") as never);
    await expect(member.ilm.list()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(member.contracts.list()).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});
