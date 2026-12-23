import crypto from "crypto";
import { and, eq, gt } from "drizzle-orm";
import { SignJWT, jwtVerify, type JWTPayload } from "jose";
import { auditTrail, sessions, users } from "../../drizzle/schema";
import { getDb } from "../db";
import { attachTenantMembership } from "../_core/tenantMembership";
import { isPlatformOwnerIdentity } from "./platformOwner";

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

function getSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET must be configured with at least 32 characters");
  }
  return new TextEncoder().encode(secret);
}

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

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

    await attachTenantMembership(user);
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
  await attachTenantMembership(user);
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
): Promise<{ accessToken: string; refreshToken: string } | null> {
  const db = await getDb();
  if (!db) return null;

  const oldHash = hashToken(oldRefreshToken);
  const sessionRows = await db
    .select()
    .from(sessions)
    .where(eq(sessions.refreshTokenHash, oldHash))
    .limit(1);

  if (sessionRows.length === 0) return null;
  const session = sessionRows[0];

  if (session.revoked) {
    await db.update(sessions).set({ revoked: true }).where(eq(sessions.userId, session.userId));
    await db.insert(auditTrail).values({
      tenantId: session.tenantId,
      actorId: String(session.userId),
      action: "refresh_token_reuse_detected",
      entityType: "session",
      entityId: String(session.id),
      ipAddress: ipAddress ?? null,
      newValue: {
        outcome: "blocked",
        reason: "Revoked token reused — all sessions invalidated",
      },
    });
    return null;
  }

  if (new Date() > session.expiresAt) {
    await db.update(sessions).set({ revoked: true }).where(eq(sessions.id, session.id));
    await db.insert(auditTrail).values({
      tenantId: session.tenantId,
      actorId: String(session.userId),
      action: "refresh_token_expired",
      entityType: "session",
      entityId: String(session.id),
      ipAddress: ipAddress ?? null,
      newValue: { outcome: "failure" },
    });
    return null;
  }

  await db.update(sessions).set({ revoked: true }).where(eq(sessions.id, session.id));
  await db.insert(auditTrail).values({
    tenantId: session.tenantId,
    actorId: String(session.userId),
    action: "token_refreshed",
    entityType: "session",
    entityId: String(session.id),
    ipAddress: ipAddress ?? null,
    newValue: { outcome: "success" },
  });

  return createSession(session.userId, ipAddress, session.deviceInfo || undefined);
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

export async function revokeAllUserSessions(userId: number, ipAddress?: string): Promise<void> {
  const db = await getDb();
  if (!db) return;

  const userRows = await db.select({ tenantId: users.tenantId }).from(users).where(eq(users.id, userId)).limit(1);

  await db.update(sessions).set({ revoked: true }).where(eq(sessions.userId, userId));
  await db.insert(auditTrail).values({
    tenantId: userRows[0]?.tenantId ?? "default",
    actorId: String(userId),
    action: "all_sessions_revoked",
    entityType: "session",
    ipAddress: ipAddress ?? null,
    newValue: { outcome: "success" },
  });
}
