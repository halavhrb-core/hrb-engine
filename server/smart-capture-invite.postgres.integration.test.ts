import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb } from "./db";
import {
  consumeSmartCaptureInvite,
  hashSmartCaptureInviteToken,
  lockActiveSmartCaptureInviteIssuer,
} from "./smartCaptureInviteStore";

const describeDb = process.env.DATABASE_URL ? describe : describe.skip;
type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;

describeDb("SMART_CAPTURE_QR_INVITE — live PostgreSQL", () => {
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const tenantA = `sci-a-${suffix}`.slice(0, 63);
  const tenantB = `sci-b-${suffix}`.slice(0, 63);
  const activeOpenId = `sci-active-${suffix}`.slice(0, 63);
  const revokedOpenId = `sci-revoked-${suffix}`.slice(0, 63);
  const issuerOpenId = `sci-issuer-${suffix}`.slice(0, 63);
  const disabledOpenId = `sci-disabled-${suffix}`.slice(0, 63);
  const sessionId = randomUUID();
  const validToken = `valid-${randomUUID()}`;
  const expiredToken = `expired-${randomUUID()}`;
  const revokedToken = `revoked-${randomUUID()}`;
  const disabledToken = `disabled-${randomUUID()}`;
  let db: Database | null = null;
  let activeUserId = 0;
  let revokedUserId = 0;
  let issuerUserId = 0;
  let disabledUserId = 0;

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
    const users = await database().execute(sql`
      INSERT INTO users (openid, name, role, status)
      VALUES
        (${activeOpenId}, 'Smart Capture Active Member', 'user', 'active'),
        (${revokedOpenId}, 'Smart Capture Revoked Member', 'user', 'active'),
        (${issuerOpenId}, 'Smart Capture Tenant Admin', 'admin', 'active'),
        (${disabledOpenId}, 'Smart Capture Disabled Admin', 'admin', 'disabled')
      RETURNING id, openid
    `);
    for (const row of users.rows as Array<{ id: number; openid: string }>) {
      if (row.openid === activeOpenId) activeUserId = Number(row.id);
      if (row.openid === revokedOpenId) revokedUserId = Number(row.id);
      if (row.openid === issuerOpenId) issuerUserId = Number(row.id);
      if (row.openid === disabledOpenId) disabledUserId = Number(row.id);
    }
    if (!activeUserId || !revokedUserId || !issuerUserId || !disabledUserId) {
      throw new Error("Synthetic invite users were not created");
    }
    await database().execute(sql`
      INSERT INTO tenant_memberships (user_open_id, tenant_id, tenant_role, status)
      VALUES
        (${activeOpenId}, ${tenantA}, 'member', 'active'),
        (${revokedOpenId}, ${tenantA}, 'member', 'revoked'),
        (${issuerOpenId}, ${tenantA}, 'tenant_admin', 'active'),
        (${disabledOpenId}, ${tenantA}, 'tenant_admin', 'active')
    `);
    await database().execute(sql`
      INSERT INTO smart_capture_sessions (
        session_id, tenant_id, title, target_type, status, capture_plan,
        required_count, completed_count, completion_percent, created_by_user_id
      )
      VALUES (
        ${sessionId}::uuid, ${tenantA}, 'Synthetic QR session', 'site', 'IN_PROGRESS',
        '[]'::jsonb, 0, 0, 0, ${activeUserId}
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
          ${hashSmartCaptureInviteToken(validToken)}, now() + interval '15 minutes',
          ${activeUserId}, now()
        ),
        (
          ${randomUUID()}::uuid, ${tenantA}, ${sessionId}::uuid,
          ${hashSmartCaptureInviteToken(expiredToken)}, now() - interval '1 minute',
          ${activeUserId}, now() - interval '2 minutes'
        ),
        (
          ${randomUUID()}::uuid, ${tenantA}, ${sessionId}::uuid,
          ${hashSmartCaptureInviteToken(revokedToken)}, now() + interval '15 minutes',
          ${activeUserId}, now()
        ),
        (
          ${randomUUID()}::uuid, ${tenantA}, ${sessionId}::uuid,
          ${hashSmartCaptureInviteToken(disabledToken)}, now() + interval '15 minutes',
          ${activeUserId}, now()
        )
    `);
  });

  afterAll(async () => {
    if (!db) return;
    await database().execute(sql`DELETE FROM smart_capture_invites WHERE tenant_id IN (${tenantA}, ${tenantB})`);
    await database().execute(sql`DELETE FROM smart_capture_sessions WHERE tenant_id IN (${tenantA}, ${tenantB})`);
    await database().execute(sql`DELETE FROM tenant_memberships WHERE user_open_id IN (${activeOpenId}, ${revokedOpenId}, ${issuerOpenId}, ${disabledOpenId})`);
    await database().execute(sql`DELETE FROM users WHERE openid IN (${activeOpenId}, ${revokedOpenId}, ${issuerOpenId}, ${disabledOpenId})`);
    await database().execute(sql`DELETE FROM tenants WHERE id IN (${tenantA}, ${tenantB})`);
  });

  it("allows exactly one winner when the same invite is redeemed concurrently", async () => {
    const results = await Promise.all([
      consumeSmartCaptureInvite(database(), { tenantId: tenantA, userId: activeUserId, token: validToken }),
      consumeSmartCaptureInvite(database(), { tenantId: tenantA, userId: activeUserId, token: validToken }),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(results.find(Boolean)).toMatchObject({ sessionId });
  });

  it("rejects replay after the first atomic redemption", async () => {
    await expect(
      consumeSmartCaptureInvite(database(), { tenantId: tenantA, userId: activeUserId, token: validToken }),
    ).resolves.toBeNull();
  });

  it("rejects expired tokens", async () => {
    await expect(
      consumeSmartCaptureInvite(database(), { tenantId: tenantA, userId: activeUserId, token: expiredToken }),
    ).resolves.toBeNull();
  });

  it("does not reveal or redeem an invite across tenants", async () => {
    await expect(
      consumeSmartCaptureInvite(database(), { tenantId: tenantB, userId: activeUserId, token: validToken }),
    ).resolves.toBeNull();
  });

  it("rejects a redeeming user whose tenant membership is revoked", async () => {
    await expect(
      consumeSmartCaptureInvite(database(), { tenantId: tenantA, userId: revokedUserId, token: revokedToken }),
    ).resolves.toBeNull();
  });

  it("rejects a disabled redeeming account even when its tenant membership is active", async () => {
    await expect(
      consumeSmartCaptureInvite(database(), {
        tenantId: tenantA,
        userId: disabledUserId,
        token: disabledToken,
      }),
    ).resolves.toBeNull();
  });

  it("locks an active elevated tenant issuer and rejects an ordinary member", async () => {
    await database().transaction(async tx => {
      await expect(
        lockActiveSmartCaptureInviteIssuer(tx, { tenantId: tenantA, userId: issuerUserId }),
      ).resolves.toBe(true);
      await expect(
        lockActiveSmartCaptureInviteIssuer(tx, { tenantId: tenantA, userId: activeUserId }),
      ).resolves.toBe(false);
    });
  });

  it("rejects a disabled issuer even when its elevated tenant membership is active", async () => {
    await database().transaction(async tx => {
      await expect(
        lockActiveSmartCaptureInviteIssuer(tx, {
          tenantId: tenantA,
          userId: disabledUserId,
        }),
      ).resolves.toBe(false);
    });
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
    expect(stored).not.toContain(revokedToken);
  });
});

