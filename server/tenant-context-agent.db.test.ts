import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { User } from "../drizzle/schema";
import type { TrpcContext } from "./_core/context";
import { getDb } from "./db";
import { appRouter } from "./routers";

type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;
const describeDb = process.env.DATABASE_URL ? describe : describe.skip;

function admin(id: number, tenantId: string, openId: string): User {
  const now = new Date();
  return { id, openId, name: openId, email: `${openId}@example.invalid`, loginMethod: "integration-test", role: "admin", tenantId, status: "active", createdAt: now, updatedAt: now, lastSignedIn: now, oauthProvider: null, oauthProviderId: null };
}

function context(actor: User): TrpcContext {
  return { user: actor, req: { protocol: "https", headers: {} } as TrpcContext["req"], res: { clearCookie: () => undefined } as unknown as TrpcContext["res"] };
}

describeDb("TENANT_CONTEXT_AGENT — verified membership isolation", () => {
  let db: Database | null = null;
  let platformOwner: User | null = null;
  let tenantAdminB: User | null = null;
  let tenantA = "";
  let tenantB = "";
  let sourceA = "";
  let sourceB = "";
  const previousOwnerIds = process.env.PLATFORM_OWNER_USER_IDS;

  beforeAll(async () => {
    db = await getDb();
    if (!db) throw new Error("test database unavailable");
    const suffix = `${Date.now()}${Math.floor(Math.random() * 10000)}`;
    tenantA = `ctx-a-${suffix}`.slice(0, 63);
    tenantB = `ctx-b-${suffix}`.slice(0, 63);
    sourceA = `tenant-context-a-${suffix}`;
    sourceB = `tenant-context-b-${suffix}`;
    await db.execute(sql`INSERT INTO tenants (id, name, plan, is_active) VALUES (${tenantA}, 'Context A', 'starter', true), (${tenantB}, 'Context B', 'starter', true)`);
    const userA = await db.execute(sql`INSERT INTO users (openid, name, email, loginmethod, role, tenant_id, status) VALUES (${`ctx-a-${suffix}`}, 'Global Platform Owner', ${`ctx-a-${suffix}@example.invalid`}, 'integration-test', 'admin', ${tenantA}, 'active') RETURNING id`);
    const userB = await db.execute(sql`INSERT INTO users (openid, name, email, loginmethod, role, tenant_id, status) VALUES (${`ctx-b-${suffix}`}, 'Tenant Admin B', ${`ctx-b-${suffix}@example.invalid`}, 'integration-test', 'admin', ${tenantB}, 'active') RETURNING id`);
    platformOwner = admin(Number((userA.rows[0] as { id: number }).id), tenantA, `ctx-a-${suffix}`);
    tenantAdminB = admin(Number((userB.rows[0] as { id: number }).id), tenantB, `ctx-b-${suffix}`);
    process.env.PLATFORM_OWNER_USER_IDS = String(platformOwner.id);

    for (const [sourceId, tenantId, userId] of [[sourceA, tenantA, platformOwner.id], [sourceB, tenantB, tenantAdminB.id]] as const) {
      await db.execute(sql`
        INSERT INTO source_registry (source_id, tenant_id, owner_id, classification, purpose, tags, current_version, status, storage_path, mime_type, file_size_bytes, created_at)
        VALUES (${sourceId}, ${tenantId}, ${userId}, 'TENANT_APPROVED_SOURCE', 'tenant context', ${JSON.stringify(["tenant-context", "tenant-approved"])}, 1, 'VERIFIED', ${`sources/${tenantId}/${sourceId}/v1.txt`}, 'text/plain', 64, ${Date.now()})
      `);
      await db.execute(sql`
        INSERT INTO source_versions (source_id, tenant_id, version, sha256, storage_path, file_size_bytes, status, created_by, created_at, verified_at, verified_by)
        VALUES (${sourceId}, ${tenantId}, 1, ${"a".repeat(64)}, ${`sources/${tenantId}/${sourceId}/v1.txt`}, 64, 'VERIFIED', ${userId}, ${Date.now()}, ${Date.now()}, ${userId})
      `);
    }
  });

  afterAll(async () => {
    if (db && platformOwner && tenantAdminB) {
      await db.execute(sql`DELETE FROM source_versions WHERE source_id IN (${sourceA}, ${sourceB})`);
      await db.execute(sql`DELETE FROM source_registry WHERE source_id IN (${sourceA}, ${sourceB})`);
      await db.execute(sql`DELETE FROM users WHERE id IN (${platformOwner.id}, ${tenantAdminB.id})`);
      await db.execute(sql`DELETE FROM tenants WHERE id IN (${tenantA}, ${tenantB})`);
    }
    if (previousOwnerIds === undefined) delete process.env.PLATFORM_OWNER_USER_IDS; else process.env.PLATFORM_OWNER_USER_IDS = previousOwnerIds;
  });

  it("runs four tenant-scoped operational agents, audits them, and denies a tenant admin", async () => {
    const responseA = await appRouter.createCaller(context(platformOwner!)).sourceAgent.ask({ agentId: "tenant-context", question: "ما وضع منشأتي ونواقصها المثبتة؟" });
    expect(responseA.status).toBe("ANSWERABLE");
    expect(responseA.tenant_scope).toBe("SERVER_VERIFIED_MEMBERSHIP");
    expect(responseA.pg_evidence.map((item: { source_id: string }) => item.source_id)).toEqual([sourceA]);
    expect(JSON.stringify(responseA)).not.toContain(sourceB);
    expect(responseA.answer).toContain("لا يستخدم ملفات عامة أو ذاكرة وكيل آخر");

    const operationalAgents = [
      { agentId: "accounting", question: "ما حالة التكامل المحاسبي والبيانات المالية المثبتة؟" },
      { agentId: "logistics", question: "ما حالة الشحنات والأسطول والخريطة المثبتة؟" },
      { agentId: "spare-parts", question: "ما حالة مخزون قطع الغيار والبيانات المعتمدة؟" },
      { agentId: "platform-maintenance", question: "ما حالة تشغيل المنصة والنشر والمستودع؟" },
    ] as const;

    for (const request of operationalAgents) {
      const response = await appRouter.createCaller(context(platformOwner!)).sourceAgent.ask(request);
      expect(response.agent_id).toBe(request.agentId);
      expect(response.status).toBe("ANSWERABLE");
      expect(response.tenant_scope).toBe("SERVER_VERIFIED_MEMBERSHIP");
      expect(response.restrictions).toEqual({
        external_web: "DENY",
        external_knowledge: "DENY",
        model_synthesis: "NOT_USED",
      });
      expect(response.evidence_count).toBeGreaterThan(0);
      expect(JSON.stringify(response)).not.toContain(sourceB);
    }

    const audited = await db!.execute(sql`
      SELECT entity_id, new_value
      FROM audit_trail
      WHERE tenant_id = ${tenantA}
        AND actor_id = ${String(platformOwner!.id)}
        AND action = 'AGENT_RESPONSE'
        AND entity_type = 'source_agent'
      ORDER BY id DESC
      LIMIT 5
    `);
    expect(new Set((audited.rows as any[]).map(row => row.entity_id))).toEqual(
      new Set(["tenant-context", ...operationalAgents.map(item => item.agentId)]),
    );
    for (const row of audited.rows as any[]) {
      expect(row.new_value.tool).toBe("verified_source_retrieval");
      expect(row.new_value.question_sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(row.new_value.secret_values_included).toBe(false);
    }

    await expect(
      appRouter.createCaller(context(tenantAdminB!)).sourceAgent.ask({ agentId: "tenant-context", question: "ما وضع منشأتي ونواقصها المثبتة؟" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
