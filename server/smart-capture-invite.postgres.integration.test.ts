import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb } from "./db";
import {
  consumeSmartCaptureInvite,
  hashSmartCaptureInviteToken,
} from "./smartCaptureInviteStore";

const describeDb = process.env.DATABASE_URL ? describe : describe.skip;
type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;

describeDb("SMART_CAPTURE_QR_INVITE — live PostgreSQL", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const tenantA = `sci-a-${suffix}`.slice(0, 63);
  const tenantB = `sci-b-${suffix}`.slice(0, 63);
  const sessionId = randomUUID();
  const validToken = `valid-${randomUUID()}`;
  const expiredToken = `expired-${randomUUID()}`;
  let db: Database | null = null;

  const database = (): Database => {
    if (!db) throw new Error("PostgreSQL fixture is not initialized");
    return db;
  };

  beforeAll(async () => {
    db = await getDb();
    if (!db) throw new Error("DATABASE_URL is set but PostgreSQL is unavailable");
    await database().execute(sql`
      INSERT INTO tenants (id, name, plan, is_active)
      VALUES
        (${tenantA}, 'Smart Capture Invite A', 'starter', true),
        (${tenantB}, 'Smart Capture Invite B', 'starter', true)
    `);
    await database().execute(sql`
      INSERT INTO smart_capture_sessions (
        session_id, tenant_id, title, target_type, status, capture_plan,
        required_count, completed_count, completion_percent, created_by_user_id
      )
      VALUES (
        ${sessionId}::uuid, ${tenantA}, 'Synthetic QR session', 'site', 'IN_PROGRESS',
        '[]'::jsonb, 0, 0, 0, 1
      )
    `);
    await database().execute(sql`
      INSERT INTO smart_capture_invites (
        invite_id, tenant_id, session_id, token_hash, expires_at,
        issued_by_user_id, created_at
      )
      VALUES
        (
          ${randomUUID()}::uuid, ${tenantA}, ${sessionId}::uuid,
          ${hashSmartCaptureInviteToken(validToken)}, now() + interval '15 minutes', 1, now()
        ),
        (
          ${randomUUID()}::uuid, ${tenantA}, ${sessionId}::uuid,
          ${hashSmartCaptureInviteToken(expiredToken)}, now() - interval '1 minute', 1,
          now() - interval '2 minutes'
        )
    `);
  });

  afterAll(async () => {
    if (!db) return;
    await database().execute(sql`DELETE FROM smart_capture_invites WHERE tenant_id IN (${tenantA}, ${tenantB})`);
    await database().execute(sql`DELETE FROM smart_capture_sessions WHERE tenant_id IN (${tenantA}, ${tenantB})`);
    await database().execute(sql`DELETE FROM tenants WHERE id IN (${tenantA}, ${tenantB})`);
  });

  it("allows exactly one winner when the same invite is redeemed concurrently", async () => {
    const results = await Promise.all([
      consumeSmartCaptureInvite(database(), { tenantId: tenantA, userId: 101, token: validToken }),
      consumeSmartCaptureInvite(database(), { tenantId: tenantA, userId: 102, token: validToken }),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(results.find(Boolean)).toMatchObject({ sessionId });
  });

  it("rejects replay after the first atomic redemption", async () => {
    await expect(
      consumeSmartCaptureInvite(database(), { tenantId: tenantA, userId: 103, token: validToken }),
    ).resolves.toBeNull();
  });

  it("rejects expired tokens", async () => {
    await expect(
      consumeSmartCaptureInvite(database(), { tenantId: tenantA, userId: 104, token: expiredToken }),
    ).resolves.toBeNull();
  });

  it("does not reveal or redeem an invite across tenants", async () => {
    await expect(
      consumeSmartCaptureInvite(database(), { tenantId: tenantB, userId: 105, token: validToken }),
    ).resolves.toBeNull();
  });

  it("stores only a SHA-256 digest, never the bearer token", async () => {
    const row = await database().execute(sql`
      SELECT token_hash
      FROM smart_capture_invites
      WHERE tenant_id = ${tenantA} AND session_id = ${sessionId}::uuid
      ORDER BY created_at DESC
      LIMIT 1
    `);
    const stored = String((row.rows[0] as { token_hash: string }).token_hash);
    expect(stored).toHaveLength(64);
    expect(stored).not.toContain(validToken);
    expect(stored).not.toContain(expiredToken);
  });
});
