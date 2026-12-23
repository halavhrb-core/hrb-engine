import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import { users, type User } from "../../drizzle/schema";
import { specialistScope } from "./appScope";
import { COOKIE_NAME } from "../../shared/const";
import { sdk } from "./sdk";
import { verifyAccessToken } from "../auth/sessions";
import { getDb } from "../db";
import { eq } from "drizzle-orm";
import { attachTenantMembership, type AuthenticatedTenantUser } from "./tenantMembership";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: AuthenticatedTenantUser | null;
};

type HrbExpressContextOptions = Pick<CreateExpressContextOptions, "req" | "res">;

/**
 * Every identity returned here comes from a cryptographically verified source:
 *
 *   1. sdk.authenticateRequest        — platform OAuth session
 *   2. verifyAccessToken on Bearer    — signed JWT, re-read from the users table
 *   3. verifyAccessToken on cookie    — same signature check
 *
 * What was removed, and why it must not return:
 *
 * Two branches used to decode `Authorization: Bearer <token>` and the
 * `hrb_session` cookie with `JSON.parse(Buffer.from(token, "base64"))` and
 * accept the result as the caller's identity. base64 is an encoding, not a
 * signature, so anyone could send
 *
 *     base64({"email":"x@y.z","role":"admin","exp":<now+1h>})
 *
 * and be admitted. The cookie branch was worse: it hardcoded `role: "admin"`
 * without reading any role from the payload, so any well-formed cookie became a
 * platform administrator. Both hardcoded `id: 1`, attaching a forged identity to
 * a real database row.
 *
 * The first branch was commented "preview mode — no DB required", but nothing
 * limited it to a preview: no environment check, no build flag, no host
 * allowlist. It was live on every request in the canonical branch. Re-adding it
 * behind `if (!ENV.isProduction)` would not be acceptable either, because one
 * misconfigured variable would silently reopen administrative access to
 * anonymous callers. Unauthenticated previewing belongs to genuinely open
 * endpoints (OPEN_PATHS in trpc.ts), never to a forged session.
 */
export async function createContext(
  opts: HrbExpressContextOptions
): Promise<TrpcContext> {
  let user: AuthenticatedTenantUser | null = null;

  const scoped = specialistScope(opts.req) !== null;
  try {
    user = (await sdk.authenticateRequest(opts.req, scoped)) as AuthenticatedTenantUser;
  } catch {
    user = null;
  }

  if (!user && !scoped && !opts.req.cookies?.[COOKIE_NAME]) {
    const authHeader = opts.req.headers.authorization;
    if (authHeader?.startsWith("Bearer ")) {
      user = (await resolveSignedToken(authHeader.slice(7).trim())) as AuthenticatedTenantUser | null;
    }
  }

  if (!user && !opts.req.cookies?.[COOKIE_NAME]) {
    const cookieToken = opts.req.cookies?.["hrb_session"];
    if (typeof cookieToken === "string" && cookieToken.length > 0) {
      user = (await resolveSignedToken(cookieToken.trim())) as AuthenticatedTenantUser | null;
    }
  }

  if (user?.status && user.status !== "active") user = null;

  // Tenant scope is derived server-side from an active membership row, never
  // from a token payload, so a caller cannot widen their own scope.
  if (user) {
    // A profile column is not proof of membership. A failed, empty or ambiguous
    // lookup must not resurrect that tenant or a role from a previous session.
    const stored = user.tenantId?.trim();
    user = { ...user, tenantId: "", tenantRole: null };
    try {
      const member = await attachTenantMembership(user);
      if (member.tenantRole && (!stored || stored === "default" || stored === member.tenantId)) {
        user = member;
      }
    } catch {
      // A membership lookup failure must not upgrade the request to an unscoped
      // identity; downstream tenant resolution stays fail-closed.
    }
  }

  return {
    req: opts.req,
    res: opts.res,
    user,
  };
}

/**
 * Verifies a signed token and returns the *stored* user row. The row is re-read
 * on every request so a disabled or deleted account cannot keep acting on a
 * token that was valid when issued.
 */
async function resolveSignedToken(token: string): Promise<User | null> {
  if (!token) return null;

  let payload: Awaited<ReturnType<typeof verifyAccessToken>> = null;
  try {
    payload = await verifyAccessToken(token);
  } catch {
    return null;
  }
  if (!payload) return null;

  const db = await getDb();
  if (!db) return null;

  const rows = await db.select().from(users).where(eq(users.id, payload.userId)).limit(1);
  const stored = rows[0];
  if (!stored) return null;
  if (stored.status && stored.status !== "active") return null;

  return stored;
}
