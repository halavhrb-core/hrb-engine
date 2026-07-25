import crypto from "crypto";
import { eq, and } from "drizzle-orm";
import { getDb } from "../db";
import { sessions, auditLogs, users } from "../../drizzle/schema";
import { SignJWT, jwtVerify } from "jose";

const ACCESS_TOKEN_EXPIRY = "30m";
const REFRESH_TOKEN_EXPIRY_DAYS = 7;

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

export async function createAccessToken(userId: number, role: string, tenantId: string): Promise<string> {
  return new SignJWT({ userId, role, tenantId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(ACCESS_TOKEN_EXPIRY)
    .setIssuer("hrb-engine")
    .sign(getSecret());
}

export async function verifyAccessToken(token: string): Promise<{ userId: number; role: string; tenantId: string } | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret(), { issuer: "hrb-engine" });
    return {
      userId: payload.userId as number,
      role: payload.role as string,
      tenantId: payload.tenantId as string,
    };
  } catch {
    return null;
  }
}

export async function createSession(
  userId: number,
  ipAddress?: string,
  deviceInfo?: string
): Promise<{ accessToken: string; refreshToken: string }> {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");

  // Get user for claims
  const userRows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (userRows.length === 0) throw new Error("User not found");
  const user = userRows[0];

  const refreshToken = crypto.randomBytes(64).toString("hex");
  const refreshTokenHash = hashToken(refreshToken);
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000);

  await db.insert(sessions).values({
    userId,
    // Never persist the bearer credential itself. Keep only its one-way hash.
    refreshToken: refreshTokenHash,
    refreshTokenHash,
    deviceInfo: deviceInfo || null,
    ipAddress: ipAddress || null,
    expiresAt,
    revoked: false,
  });

  const accessToken = await createAccessToken(userId, user.role, user.tenantId || "default");

  // Audit
  await db.insert(auditLogs).values({
    userId,
    tenantId: user.tenantId,
    action: "session_created",
    entityType: "session",
    ipAddress,
    auditStatus: "success",
  });

  return { accessToken, refreshToken };
}

export async function refreshSession(
  oldRefreshToken: string,
  ipAddress?: string
): Promise<{ accessToken: string; refreshToken: string } | null> {
  const db = await getDb();
  if (!db) return null;

  const oldHash = hashToken(oldRefreshToken);

  // Find session by hash (including revoked for reuse detection)
  const sessionRows = await db
    .select()
    .from(sessions)
    .where(eq(sessions.refreshTokenHash, oldHash))
    .limit(1);

  if (sessionRows.length === 0) {
    // Token not found at all
    return null;
  }

  const session = sessionRows[0];

  // REUSE DETECTION: If token was already revoked, this is a potential theft
  if (session.revoked) {
    // Revoke ALL sessions for this user (security breach)
    await db.update(sessions).set({ revoked: true }).where(eq(sessions.userId, session.userId));
    await db.insert(auditLogs).values({
      userId: session.userId,
      action: "refresh_token_reuse_detected",
      entityType: "session",
      ipAddress,
      metadata: { reason: "Revoked token reused — all sessions invalidated" },
      auditStatus: "blocked",
    });
    return null;
  }

  // Check expiry
  if (new Date() > session.expiresAt) {
    await db.update(sessions).set({ revoked: true }).where(eq(sessions.id, session.id));
    await db.insert(auditLogs).values({
      userId: session.userId,
      action: "refresh_token_expired",
      entityType: "session",
      ipAddress,
      auditStatus: "failure",
    });
    return null;
  }

  // Revoke old token (rotation)
  await db.update(sessions).set({ revoked: true }).where(eq(sessions.id, session.id));

  // Audit successful refresh
  await db.insert(auditLogs).values({
    userId: session.userId,
    action: "token_refreshed",
    entityType: "session",
    ipAddress,
    auditStatus: "success",
  });

  // Create new session
  return createSession(session.userId, ipAddress, session.deviceInfo || undefined);
}

export async function revokeSession(refreshToken: string): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;

  const hash = hashToken(refreshToken);
  const result = await db
    .update(sessions)
    .set({ revoked: true })
    .where(eq(sessions.refreshTokenHash, hash));

  return true;
}

export async function revokeAllUserSessions(userId: number, ipAddress?: string): Promise<void> {
  const db = await getDb();
  if (!db) return;

  await db.update(sessions).set({ revoked: true }).where(eq(sessions.userId, userId));

  await db.insert(auditLogs).values({
    userId,
    action: "all_sessions_revoked",
    entityType: "session",
    ipAddress,
    auditStatus: "success",
  });
}
