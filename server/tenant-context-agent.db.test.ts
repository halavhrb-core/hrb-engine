import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { User } from "../drizzle/schema";
import type { TrpcContext } from "./_core/context";
import { getDb } from "./db";
import { appRouter } from "./routers";

type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;
const describeDb = process.env.DATABASE_URL ? describe : describe.skip;

function owner(id: number, tenantId: string, openId: string): User {
  const now = new Date();
  return { id, openId, name: openId, email: `${openId}@example.invalid`, loginMethod: "integration-test", role: "admin", tenantId, status: "active", createdAt: now, updatedAt: now, lastSignedIn: now, oauthProvider: null, oauthProviderId: null };
}

function context(actor: User): TrpcContext {
  return { user: actor, req: { protocol: "https", headers: {} } as TrpcContext["req"], res: { clearCookie: () => undefined } as unknown as TrpcContext["res"] };
}

describeDb("TENANT_CONTEXT_AGENT — verified membership isolation", () => {
  let db: Database | null = null;
  let ownerA: User | null = null;
  let ownerB: User | null = null;
  let tenantA = "";
  let tenantB = "";
  let sourceA = "";
  let sourceB = "";

  beforeAll(async () => {
    db = await getDb();
    if (!db) throw new Error("test database unavailable");
    const suffix = `${Date.now()}${Math.floor(Math.random() * 10000)}`;
    tenantA = `ctx-a-${suffix}`.slice(0, 63);
    tenantB = `ctx-b-${suffix}`.slice(0, 63);
    sourceA = `tenant-context-a-${suffix}`;
    sourceB = `tenant-context-b-${suffix}`;
    await db.execute(sql`INSERT INTO tenants (id, name, plan, is_active) VALUES (${tenantA}, 'Context A', 'starter', true), (${tenantB}, 'Context B', 'starter', true)`);
    const userA = await db.execute(sql`INSERT INTO users (openid, name, email, loginmethod, role, tenant_id, status) VALUES (${`ctx-a-${suffix}`}, 'Context A', ${`ctx-a-${suffix}@example.invalid`}, 'integration-test', 'admin', ${tenantA}, 'active') RETURNING id`);
    const userB = await db.execute(sql`INSERT INTO users (openid, name, email, loginmethod, role, tenant_id, status) VALUES (${`ctx-b-${suffix}`}, 'Context B', ${`ctx-b-${suffix}@example.invalid`}, 'integration-test', 'admin', ${tenantB}, 'active') RETURNING id`);
    ownerA = owner(Number((userA.rows[0] as { id: number }).id), tenantA, `ctx-a-${suffix}`);
    ownerB = owner(Number((userB.rows[0] as { id: number }).id), tenantB, `ctx-b-${suffix}`);

    for (const [sourceId, tenantId, userId] of [[sourceA, tenantA, ownerA.id], [sourceB, tenantB, ownerB.id]] as const) {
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
    if (db && ownerA && ownerB) {
      await db.execute(sql`DELETE FROM source_versions WHERE source_id IN (${sourceA}, ${sourceB})`);
      await db.execute(sql`DELETE FROM source_registry WHERE source_id IN (${sourceA}, ${sourceB})`);
      await db.execute(sql`DELETE FROM users WHERE id IN (${ownerA.id}, ${ownerB.id})`);
      await db.execute(sql`DELETE FROM tenants WHERE id IN (${tenantA}, ${tenantB})`);
    }
  });

  it("returns only the active tenant's verified source to its tenant-context agent", async () => {
    const responseA = await appRouter.createCaller(context(ownerA!)).sourceAgent.ask({ agentId: "tenant-context", question: "ما وضع منشأتي ونواقصها المثبتة؟" });
    expect(responseA.status).toBe("ANSWERABLE");
    expect(responseA.tenant_scope).toBe("SERVER_VERIFIED_MEMBERSHIP");
    expect(responseA.pg_evidence.map((item: { source_id: string }) => item.source_id)).toEqual([sourceA]);
    expect(responseA.answer).toContain("لا يستخدم ملفات عامة أو ذاكرة وكيل آخر");

    const responseB = await appRouter.createCaller(context(ownerB!)).sourceAgent.ask({ agentId: "tenant-context", question: "ما وضع منشأتي ونواقصها المثبتة؟" });
    expect(responseB.status).toBe("ANSWERABLE");
    expect(responseB.pg_evidence.map((item: { source_id: string }) => item.source_id)).toEqual([sourceB]);
    expect(JSON.stringify(responseB)).not.toContain(sourceA);
  });
});
