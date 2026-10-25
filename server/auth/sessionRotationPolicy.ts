import { createHash, createHmac } from "node:crypto";

export const REFRESH_RETRY_GRACE_MS = 10_000;

export type LockedRefreshDecision =
  | "ROTATE"
  | "RETRY_SUCCESSOR"
  | "EXPIRED"
  | "REUSE_REVOKE_ALL";

export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function refreshRequestContext(ipAddress?: string, userAgent?: string): string | null {
  let ip = ipAddress?.trim() || "";
  if (ip.startsWith("::ffff:")) ip = ip.slice(7);
  if (!ip) return null;
  const normalizedAgent = (userAgent?.trim().replace(/\s+/g, " ") || "unknown").slice(0, 512);
  return `${ip}\0${normalizedAgent}`;
}

export function deriveRefreshSuccessor(token: string, secret: string, requestContext: string): string {
  if (!token || secret.length < 32 || !requestContext) {
    throw new Error("REFRESH_ROTATION_SECRET_OR_CONTEXT_INVALID");
  }
  return createHmac("sha512", secret)
    .update("hrb-refresh-successor\0")
    .update(requestContext)
    .update("\0")
    .update(token)
    .digest("hex");
}

export function classifyLockedRefreshSession(
  session: { revoked: boolean; expiresAt: Date | string; refreshToken: string },
  presentedHash: string,
  now = Date.now(),
): LockedRefreshDecision {
  const expiresAt = new Date(session.expiresAt).getTime();
  if (!Number.isFinite(expiresAt) || expiresAt <= now) {
    return session.revoked ? "REUSE_REVOKE_ALL" : "EXPIRED";
  }
  if (!session.revoked) return "ROTATE";
  return session.refreshToken !== presentedHash
    ? "RETRY_SUCCESSOR"
    : "REUSE_REVOKE_ALL";
}

export function refreshRetryDeadline(now = Date.now()): Date {
  return new Date(now + REFRESH_RETRY_GRACE_MS);
}