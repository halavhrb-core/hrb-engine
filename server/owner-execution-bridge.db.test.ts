import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { User } from "../drizzle/schema";
import type { TrpcContext } from "./_core/context";
import { getDb } from "./db";
import { appRouter } from "./routers";

const describeDb = process.env.DATABASE_URL ? describe : describe.skip;

type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;

function user(id: number, tenantId: string, openId: string, role: "admin" | "user"): User {
  const now = new Date();
  return { id, openId, name: openId, email: `${openId}@example.invalid`, loginMethod: "integration-test", role, tenantId, status: "active", createdAt: now, updatedAt: now, lastSignedIn: now, oauthProvider: null, oauthProviderId: null };
}

function context(actor: User): TrpcContext {
  return { user: actor, req: { protocol: "https", headers: {} } as TrpcContext["req"], res: { clearCookie: () => undefined } as unknown as TrpcContext["res"] };
}

describeDb("OWNER_EXECUTION_BRIDGE — live PostgreSQL", () => {
  let db: Database | null = null;
  let owner: User | null = null;
  let other: User | null = null;
  let tenantId = "";
  const previousOwnerIds = process.env.PLATFORM_OWNER_USER_IDS;
  const previousExecutionEnabled = process.env.HRB_OWNER_EXECUTION_ENABLED;
  const previousExecutionUrl = process.env.HRB_OWNER_EXECUTION_N8N_URL;
  const previousExecutionToken = process.env.HRB_OWNER_EXECUTION_N8N_TOKEN;

  beforeAll(async () => {
    db = await getDb();
    if (!db) throw new Error("test database unavailable");
    const suffix = `${Date.now()}${Math.floor(Math.random() * 10000)}`;
    tenantId = `oeb-${suffix}`.slice(0, 63);
    await db.execute(sql`INSERT INTO tenants (id, name, plan, is_active) VALUES (${tenantId}, 'Owner Execution CI', 'starter', true)`);
    const ownerResult = await db.execute(sql`
      INSERT INTO users (openid, name, email, loginmethod, role, tenant_id, status)
      VALUES (${`oeb-owner-${suffix}`}, 'Owner Execution CI', ${`oeb-owner-${suffix}@example.invalid`}, 'integration-test', 'admin', ${tenantId}, 'active')
      RETURNING id
    `);
    const otherResult = await db.execute(sql`
      INSERT INTO users (openid, name, email, loginmethod, role, tenant_id, status)
      VALUES (${`oeb-other-${suffix}`}, 'Other Execution CI', ${`oeb-other-${suffix}@example.invalid`}, 'integration-test', 'user', ${tenantId}, 'active')
      RETURNING id
    `);
    const ownerId = Number((ownerResult.rows[0] as { id: number }).id);
    const otherId = Number((otherResult.rows[0] as { id: number }).id);
    owner = user(ownerId, tenantId, `oeb-owner-${suffix}`, "admin");
    other = user(otherId, tenantId, `oeb-other-${suffix}`, "user");
    process.env.PLATFORM_OWNER_USER_IDS = String(ownerId);
    delete process.env.HRB_OWNER_EXECUTION_ENABLED;
    delete process.env.HRB_OWNER_EXECUTION_N8N_URL;
    delete process.env.HRB_OWNER_EXECUTION_N8N_TOKEN;
  });

  afterAll(async () => {
    if (db && owner && other) {
      await db.execute(sql`DELETE FROM owner_execution_requests WHERE owner_user_id IN (${owner.id}, ${other.id})`);
      await db.execute(sql`DELETE FROM users WHERE id IN (${owner.id}, ${other.id})`);
      await db.execute(sql`DELETE FROM tenants WHERE id = ${tenantId}`);
    }
    if (previousOwnerIds === undefined) delete process.env.PLATFORM_OWNER_USER_IDS; else process.env.PLATFORM_OWNER_USER_IDS = previousOwnerIds;
    if (previousExecutionEnabled === undefined) delete process.env.HRB_OWNER_EXECUTION_ENABLED; else process.env.HRB_OWNER_EXECUTION_ENABLED = previousExecutionEnabled;
    if (previousExecutionUrl === undefined) delete process.env.HRB_OWNER_EXECUTION_N8N_URL; else process.env.HRB_OWNER_EXECUTION_N8N_URL = previousExecutionUrl;
    if (previousExecutionToken === undefined) delete process.env.HRB_OWNER_EXECUTION_N8N_TOKEN; else process.env.HRB_OWNER_EXECUTION_N8N_TOKEN = previousExecutionToken;
  });

  it("refuses every bridge action to a non-owner", async () => {
    await expect(appRouter.createCaller(context(other!)).ownerExecution.capabilities()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("stores a sanitized read-only request and returns a blocked receipt without dispatching externally", async () => {
    const caller = appRouter.createCaller(context(owner!));
    const submitted = await caller.ownerExecution.submit({ task: "افحص حالة النشر فقط دون تغيير أي إعداد", operationClass: "READ_ONLY" });
    expect(submitted.status).toBe("QUEUED");
    expect(submitted.task_sha256).toMatch(/^[a-f0-9]{64}$/);
    const receipt = await caller.ownerExecution.dispatchReadOnly({ requestId: submitted.request_id });
    expect(receipt.status).toBe("BLOCKED");
    expect(receipt.error_code).toBe("N8N_EXECUTION_NOT_READY");
    expect(receipt.attempts).toBe(0);
    expect(receipt.provider_status.find(item => item.provider === "n8n")?.status).toBe("AUTH_REQUIRED");
  });

  it("rejects sensitive data before creating a request receipt", async () => {
    const caller = appRouter.createCaller(context(owner!));
    await expect(caller.ownerExecution.submit({ task: "تحقق من رقم الجوال 0501234567", operationClass: "READ_ONLY" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});
