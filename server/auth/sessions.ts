import crypto from "crypto";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { SignJWT, jwtVerify, type JWTPayload } from "jose";
import { auditTrail, sessions, users } from "../../drizzle/schema";
import { getDb } from "../db";
import { isPlatformOwnerIdentity } from "./platformOwner";
import {
  classifyLockedRefreshSession,
  deriveRefreshSuccessor,
  hashRefreshToken,
  refreshRequestContext,
  refreshRetryDeadline,
} from "./sessionRotationPolicy";
import { safeSessionDevice } from "./sessionManagementPolicy";

const ACCESS_TOKEN_EXPIRY = "30m";
const REFRESH_TOKEN_EXPIRY_DAYS = 7;
const TOKEN_ISSUER = "hrb-engine";
const TOKEN_AUDIENCE = "hrb-api";
const PLATFORM_OWNER_SCOPE = "platform";

export interface AccessTokenClaims {
  userId: number;
  role: string;
  tenantId: string;
  sid: number;
  jti: string;
}

function getSecretValue(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET must be configured with at least 32 characters");
  }
  return secret;
}

function getSecret(): Uint8Array {
  return new TextEncoder().encode(getSecretValue());
}

const hashToken = hashRefreshToken;

function sessionScopeForUser(user: { id: number; role: string; tenantId?: string | null }): string {
  if (isPlatformOwnerIdentity({ id: user.id, role: user.role })) return PLATFORM_OWNER_SCOPE;
  const tenantId = user.tenantId?.trim();
  return tenantId || "default";
}

/** Parse only the signed claims required by the session-backed authorization contract. */
export function validateAccessTokenPayload(payload: JWTPayload): AccessTokenClaims | null {
  if (
    !Number.isSafeInteger(payload.userId)
    || (payload.userId as number) <= 0
    || typeof payload.role !== "string"
    || payload.role.length === 0
    || typeof payload.tenantId !== "string"
    || payload.tenantId.trim().length === 0
    || !Number.isSafeInteger(payload.sid)
    || (payload.sid as number) <= 0
    || typeof payload.jti !== "string"
    || payload.jti.length === 0
  ) {
    return null;
  }

  return {
    userId: payload.userId as number,
    role: payload.role,
    tenantId: payload.tenantId.trim(),
    sid: payload.sid as number,
    jti: payload.jti,
  };
}

export async function createAccessToken(
  userId: number,
  role: string,
  tenantId: string,
  sessionId: number,
): Promise<string> {
  if (!Number.isSafeInteger(sessionId) || sessionId <= 0) {
    throw new Error("A valid session id is required for every access token");
  }

  return new SignJWT({ userId, role, tenantId, sid: sessionId })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setJti(crypto.randomUUID())
    .setIssuedAt()
    .setExpirationTime(ACCESS_TOKEN_EXPIRY)
    .setIssuer(TOKEN_ISSUER)
    .setAudience(TOKEN_AUDIENCE)
    .sign(getSecret());
}

/**
 * Verifies the signature and then checks the server-side session and current user state.
 * Logout, session revocation, tenant movement and role/status changes therefore fail closed.
 * Platform ownership has its own non-customer session scope, so an owner can never inherit
 * the default/prospect tenant merely because the users table historically required tenant_id.
 */
export async function verifyAccessToken(token: string): Promise<AccessTokenClaims | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret(), {
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE,
    });
    const claims = validateAccessTokenPayload(payload);
    if (!claims) return null;

    const db = await getDb();
    if (!db) return null;

    const activeSessions = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(and(
        eq(sessions.id, claims.sid),
        eq(sessions.userId, claims.userId),
        eq(sessions.revoked, false),
        gt(sessions.expiresAt, new Date()),
      ))
      .limit(1);
    if (activeSessions.length !== 1) return null;

    const userRows = await db
      .select({
        id: users.id,
        role: users.role,
        tenantId: users.tenantId,
        status: users.status,
      })
      .from(users)
      .where(eq(users.id, claims.userId))
      .limit(1);
    const user = userRows[0];
    if (!user || user.status !== "active" || user.role !== claims.role) return null;

    const currentScope = sessionScopeForUser(user);
    if (currentScope !== claims.tenantId) return null;

    return claims;
  } catch {
    return null;
  }
}

export async function createSession(
  userId: number,
  ipAddress?: string,
  deviceInfo?: string,
): Promise<{ accessToken: string; refreshToken: string }> {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");

  const userRows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (userRows.length === 0 || userRows[0].status !== "active") {
    throw new Error("Active user not found");
  }
  const user = userRows[0];
  const sessionScope = sessionScopeForUser(user);

  const refreshToken = crypto.randomBytes(64).toString("hex");
  const refreshTokenHash = hashToken(refreshToken);
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000);

  const inserted = await db.insert(sessions).values({
    userId,
    tenantId: sessionScope,
    refreshToken: refreshTokenHash,
    refreshTokenHash,
    deviceInfo: deviceInfo || null,
    ipAddress: ipAddress || null,
    expiresAt,
    revoked: false,
  }).returning({ id: sessions.id });
  const sessionId = inserted[0]?.id;
  if (!sessionId) {
    throw new Error("Session creation did not return an id");
  }

  const accessToken = await createAccessToken(
    userId,
    user.role,
    sessionScope,
    sessionId,
  );

  await db.insert(auditTrail).values({
    tenantId: sessionScope,
    actorId: String(userId),
    action: "session_created",
    entityType: "session",
    entityId: String(sessionId),
    ipAddress: ipAddress ?? null,
    newValue: { outcome: "success", scope: sessionScope === PLATFORM_OWNER_SCOPE ? "platform" : "tenant" },
  });

  return { accessToken, refreshToken };
}

export async function refreshSession(
  oldRefreshToken: string,
  ipAddress?: string,
  deviceInfo?: string,
): Promise<{ accessToken: string; refreshToken: string } | null> {
  const requestContext = refreshRequestContext(ipAddress, deviceInfo);
  if (!requestContext) return null;
  const db = await getDb();
  if (!db) return null;

  const oldHash = hashToken(oldRefreshToken);

  return db.transaction(async (tx) => {
    type LockedRefreshRow = {
      id: number;
      user_id: number;
      tenant_id: string;
      refresh_token: string;
      device_info: string | null;
      expires_at: Date | string;
      revoked: boolean;
    };
    const locked = await tx.execute(sql<LockedRefreshRow>`
      SELECT id, user_id, tenant_id, refresh_token, device_info, expires_at, revoked
      FROM sessions
      WHERE refresh_token_hash = ${oldHash}
      LIMIT 1
      FOR UPDATE
    `);
    const session = locked.rows[0] as LockedRefreshRow | undefined;
    if (!session) return null;
    const now = new Date();

    const decision = classifyLockedRefreshSession({
      revoked: session.revoked,
      expiresAt: session.expires_at,
      refreshToken: session.refresh_token,
    }, oldHash, now.getTime());

    if (decision === "EXPIRED") {
      await tx.update(sessions).set({ revoked: true }).where(eq(sessions.id, session.id));
      await tx.insert(auditTrail).values({
        tenantId: session.tenant_id,
        actorId: String(session.user_id),
        action: "refresh_token_expired",
        entityType: "session",
        entityId: String(session.id),
        ipAddress: ipAddress ?? null,
        newValue: { outcome: "failure" },
      });
      return null;
    }

    if (decision === "REUSE_REVOKE_ALL") {
      await tx.update(sessions).set({ revoked: true }).where(eq(sessions.userId, session.user_id));
      await tx.insert(auditTrail).values({
        tenantId: session.tenant_id,
        actorId: String(session.user_id),
        action: "refresh_token_reuse_detected",
        entityType: "session",
        entityId: String(session.id),
        ipAddress: ipAddress ?? null,
        newValue: {
          outcome: "blocked",
          reason: "Revoked token reused outside the bounded retry window",
        },
      });
      return null;
    }

    const userRows = await tx
      .select({
        id: users.id,
        role: users.role,
        tenantId: users.tenantId,
        status: users.status,
      })
      .from(users)
      .where(eq(users.id, session.user_id))
      .limit(1);
    const user = userRows[0];
    if (!user || user.status !== "active") {
      await tx.update(sessions).set({ revoked: true }).where(eq(sessions.id, session.id));
      return null;
    }
    const currentScope = sessionScopeForUser(user);
    if (currentScope !== session.tenant_id) {
      await tx.update(sessions).set({ revoked: true }).where(eq(sessions.id, session.id));
      return null;
    }

    const successorToken = deriveRefreshSuccessor(oldRefreshToken, getSecretValue(), requestContext);
    const successorHash = hashToken(successorToken);

    if (decision === "RETRY_SUCCESSOR") {
      if (session.refresh_token !== successorHash) {
        await tx.update(sessions).set({ revoked: true }).where(eq(sessions.userId, session.user_id));
        await tx.insert(auditTrail).values({
          tenantId: currentScope,
          actorId: String(user.id),
          action: "refresh_token_context_mismatch",
          entityType: "session",
          entityId: String(session.id),
          ipAddress: ipAddress ?? null,
          newValue: {
            outcome: "blocked",
            reason: "Revoked token replayed from a different request context",
          },
        });
        return null;
      }
      const successorRows = await tx
        .select({ id: sessions.id })
        .from(sessions)
        .where(and(
          eq(sessions.userId, session.user_id),
          eq(sessions.refreshTokenHash, successorHash),
          eq(sessions.revoked, false),
          gt(sessions.expiresAt, now),
        ))
        .limit(1);
      const successor = successorRows[0];
      if (!successor) return null;
      await tx.insert(auditTrail).values({
        tenantId: currentScope,
        actorId: String(user.id),
        action: "refresh_retry_reused",
        entityType: "session",
        entityId: String(successor.id),
        ipAddress: ipAddress ?? null,
        newValue: { outcome: "success", predecessorSessionId: session.id },
      });
      return {
        accessToken: await createAccessToken(user.id, user.role, currentScope, successor.id),
        refreshToken: successorToken,
      };
    }

    const successorExpiresAt = new Date(
      now.getTime() + REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000,
    );
    const inserted = await tx.insert(sessions).values({
      userId: user.id,
      tenantId: currentScope,
      refreshToken: successorHash,
      refreshTokenHash: successorHash,
      deviceInfo: session.device_info,
      ipAddress: ipAddress || null,
      expiresAt: successorExpiresAt,
      revoked: false,
    }).returning({ id: sessions.id });
    const successorId = inserted[0]?.id;
    if (!successorId) throw new Error("Session rotation did not return an id");

    await tx.update(sessions).set({
      revoked: true,
      refreshToken: successorHash,
      expiresAt: refreshRetryDeadline(now.getTime()),
    }).where(eq(sessions.id, session.id));
    await tx.insert(auditTrail).values([
      {
        tenantId: currentScope,
        actorId: String(user.id),
        action: "token_refreshed",
        entityType: "session",
        entityId: String(session.id),
        ipAddress: ipAddress ?? null,
        newValue: { outcome: "success", successorSessionId: successorId },
      },
      {
        tenantId: currentScope,
        actorId: String(user.id),
        action: "session_created",
        entityType: "session",
        entityId: String(successorId),
        ipAddress: ipAddress ?? null,
        newValue: { outcome: "success", source: "refresh_rotation" },
      },
    ]);

    return {
      accessToken: await createAccessToken(user.id, user.role, currentScope, successorId),
      refreshToken: successorToken,
    };
  });
}


export type ActiveSessionView = {
  sessionId: number;
  current: boolean;
  device: ReturnType<typeof safeSessionDevice>["device"];
  browser: ReturnType<typeof safeSessionDevice>["browser"];
  createdAt: string;
  expiresAt: string;
};

export async function listActiveUserSessions(
  userId: number,
  tenantId: string,
  currentSessionId: number,
): Promise<ActiveSessionView[]> {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  const now = new Date();
  const rows = await db
    .select({
      id: sessions.id,
      deviceInfo: sessions.deviceInfo,
      createdAt: sessions.createdAt,
      expiresAt: sessions.expiresAt,
    })
    .from(sessions)
    .where(and(
      eq(sessions.userId, userId),
      eq(sessions.tenantId, tenantId),
      eq(sessions.revoked, false),
      gt(sessions.expiresAt, now),
    ))
    .orderBy(desc(sessions.createdAt));
  return rows.map(row => ({
    sessionId: row.id,
    current: row.id === currentSessionId,
    ...safeSessionDevice(row.deviceInfo),
    createdAt: new Date(row.createdAt).toISOString(),
    expiresAt: new Date(row.expiresAt).toISOString(),
  }));
}

export async function revokeUserSession(
  userId: number,
  tenantId: string,
  currentSessionId: number,
  targetSessionId: number,
  ipAddress?: string,
): Promise<{ revoked: boolean; current: boolean }> {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  return db.transaction(async tx => {
    const revoked = await tx
      .update(sessions)
      .set({ revoked: true })
      .where(and(
        eq(sessions.id, targetSessionId),
        eq(sessions.userId, userId),
        eq(sessions.tenantId, tenantId),
        eq(sessions.revoked, false),
        gt(sessions.expiresAt, new Date()),
      ))
      .returning({ id: sessions.id });
    if (revoked.length !== 1) return { revoked: false, current: false };
    const current = targetSessionId === currentSessionId;
    await tx.insert(auditTrail).values({
      tenantId,
      actorId: String(userId),
      action: "session_revoked_by_owner",
      entityType: "session",
      entityId: String(targetSessionId),
      ipAddress: ipAddress ?? null,
      newValue: { outcome: "success", currentSession: current },
    });
    return { revoked: true, current };
  });
}

export async function revokeSession(refreshToken: string): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;

  const hash = hashToken(refreshToken);
  await db
    .update(sessions)
    .set({ revoked: true })
    .where(eq(sessions.refreshTokenHash, hash));

  return true;
}

export async function revokeAllUserSessions(userId: number, ipAddress?: string): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");

  return db.transaction(async (tx) => {
    const userRows = await tx
      .select({ id: users.id, role: users.role, tenantId: users.tenantId })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    const user = userRows[0];
    if (!user) throw new Error("User not found");
    const scope = sessionScopeForUser(user);

    const revoked = await tx
      .update(sessions)
      .set({ revoked: true })
      .where(and(eq(sessions.userId, userId), eq(sessions.revoked, false)))
      .returning({ id: sessions.id });
    await tx.insert(auditTrail).values({
      tenantId: scope,
      actorId: String(userId),
      action: "all_sessions_revoked",
      entityType: "session",
      ipAddress: ipAddress ?? null,
      newValue: { outcome: "success", revokedSessions: revoked.length },
    });
    return revoked.length;
  });
}

