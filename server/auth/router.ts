/**
 * Auth API Router — Express routes for OAuth callbacks and direct auth endpoints.
 * tRPC handles the session-based auth, this handles OAuth redirects and OTP.
 */
import { Router, Request, Response } from "express";
import { recordAuditEvent } from "./auditRecorder";
import crypto from "crypto";
import { eq, and, isNull } from "drizzle-orm";
import { getDb } from "../db";
import { users } from "../../drizzle/schema";
import { requestOtp, verifyOtp } from "./otp";
import {
  createSession,
  refreshSession,
  revokeSession,
  revokeAllUserSessions,
  verifyAccessToken,
} from "./sessions";
import { googleOAuth, microsoftOAuth, appleOAuth } from "./oauth-adapters";
import {
  checkRouteAccess,
  resolveCurrentTenantPermissions,
} from "./rbac";
import { isPlatformOwnerIdentity, postLoginPathForIdentity } from "./platformOwner";
import { isEligibleForVerifiedOAuthLink } from "./oauthAccountLinking";
import { COOKIE_NAME, OAUTH_STATE_COOKIE, ONE_YEAR_MS } from "@shared/const";
import { getSessionCookieOptions } from "../_core/cookies";
import { sdk } from "../_core/sdk";

export const authRouter = Router();

function getIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || "";
}

const REFRESH_COOKIE_NAME = "hrb_refresh_token";
const REFRESH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const FORGOT_PASSWORD_RESPONSE_DELAY_MS = 750;

async function waitForNeutralForgotPasswordResponse(startedAt: number): Promise<void> {
  const remaining = FORGOT_PASSWORD_RESPONSE_DELAY_MS - (Date.now() - startedAt);
  if (remaining > 0) {
    await new Promise<void>((resolve) => setTimeout(resolve, remaining));
  }
}

function isSecureRequest(req: Request): boolean {
  const forwarded = req.headers["x-forwarded-proto"];
  const values = Array.isArray(forwarded)
    ? forwarded
    : forwarded?.split(",") || [];
  return (
    req.protocol === "https" ||
    values.some((value) => value.trim().toLowerCase() === "https")
  );
}

function refreshCookieOptions(req: Request) {
  const secure = isSecureRequest(req);
  return {
    httpOnly: true,
    secure,
    sameSite: (secure ? "none" : "lax") as "none" | "lax",
    path: "/api/auth",
  };
}

function setRefreshCookie(req: Request, res: Response, token: string): void {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    ...refreshCookieOptions(req),
    maxAge: REFRESH_COOKIE_MAX_AGE_MS,
  });
}

function clearRefreshCookie(req: Request, res: Response): void {
  res.clearCookie(REFRESH_COOKIE_NAME, refreshCookieOptions(req));
}

async function setCanonicalSessionCookie(
  req: Request,
  res: Response,
  user: { openId: string; name?: string | null },
): Promise<void> {
  const token = await sdk.createSessionToken(user.openId, {
    name: user.name ?? "HRB user",
    expiresInMs: ONE_YEAR_MS,
  });
  res.cookie(COOKIE_NAME, token, {
    ...getSessionCookieOptions(req),
    maxAge: ONE_YEAR_MS,
  });
}

function clearCanonicalSessionCookie(req: Request, res: Response): void {
  res.clearCookie(COOKIE_NAME, {
    ...getSessionCookieOptions(req),
    maxAge: -1,
  });
}

function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) ? normalized : null;
}

async function requestLoginOtp(req: Request, res: Response) {
  try {
    const email = normalizeEmail(req.body?.email);
    if (!email)
      return res.status(400).json({ error: "بريد إلكتروني صالح مطلوب" });

    const db = await getDb();
    if (!db) return res.status(503).json({ error: "Database unavailable" });
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.email, email), eq(users.status, "active")))
      .limit(1);
    if (rows.length === 1) await requestOtp(email, "login", getIp(req));
    return res
      .status(202)
      .json({
        success: true,
        message: "إذا كان الحساب فعالاً فسيصلك رمز التحقق",
      });
  } catch {
    console.error("[Auth] Login request failed; details redacted");
    return res.status(500).json({ error: "خطأ في الخادم" });
  }
}

// `/login` is retained for API compatibility, while this explicit endpoint is
// the reachable OTP request path because password login owns `/api/auth/login`.
authRouter.post("/login", requestLoginOtp);
authRouter.post("/request-otp", requestLoginOtp);

// OTP and password login return the same server-authoritative landing decision.
// `role=admin` alone never means platform ownership.
authRouter.post("/verify-otp", async (req: Request, res: Response) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
    if (!email || !/^\d{6}$/.test(code))
      return res
        .status(400)
        .json({ error: "البريد والرمز المكون من 6 أرقام مطلوبان" });
    const db = await getDb();
    if (!db) return res.status(503).json({ error: "Database unavailable" });
    const rows = await db
      .select()
      .from(users)
      .where(and(eq(users.email, email), eq(users.status, "active")))
      .limit(2);
    if (rows.length !== 1)
      return res.status(401).json({ error: "بيانات الدخول غير صالحة" });
    const verification = await verifyOtp(email, code, "login", getIp(req));
    if (!verification.valid)
      return res.status(401).json({ error: verification.message });
    const user = rows[0];
    await db
      .update(users)
      .set({ lastSignedIn: new Date() })
      .where(eq(users.id, user.id));
    const session = await createSession(
      user.id,
      getIp(req),
      req.headers["user-agent"],
    );
    setRefreshCookie(req, res, session.refreshToken);
    await setCanonicalSessionCookie(req, res, user);
    const identity = { id: user.id, role: user.role };
    const isPlatformOwner = isPlatformOwnerIdentity(identity);
    const authorization = await resolveCurrentTenantPermissions({
      userId: user.id,
      role: user.role,
      tenantId: isPlatformOwner ? "platform" : user.tenantId || "default",
    });
    const permissions = authorization?.permissions ?? [];
    const redirectTo = postLoginPathForIdentity(identity);
    return res.json({
      success: true,
      redirectTo,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        tenantId: user.tenantId,
        permissions,
        isPlatformOwner,
      },
    });
  } catch {
    console.error("[Auth] OTP verification failed; details redacted");
    return res.status(500).json({ error: "خطأ في الخادم" });
  }
});

authRouter.post("/refresh", async (req: Request, res: Response) => {
  try {
    const token = req.cookies?.[REFRESH_COOKIE_NAME];
    if (typeof token !== "string" || !token)
      return res.status(401).json({ error: "الجلسة منتهية" });
    const result = await refreshSession(token, getIp(req));
    if (!result) {
      clearRefreshCookie(req, res);
      return res.status(401).json({ error: "الجلسة منتهية" });
    }
    setRefreshCookie(req, res, result.refreshToken);
    const claims = await verifyAccessToken(result.accessToken);
    if (!claims) {
      clearRefreshCookie(req, res);
      clearCanonicalSessionCookie(req, res);
      return res.status(401).json({ error: "الجلسة منتهية" });
    }
    const db = await getDb();
    const [user] = db
      ? await db
          .select({ openId: users.openId, name: users.name })
          .from(users)
          .where(eq(users.id, claims.userId))
          .limit(1)
      : [];
    if (!user) {
      clearRefreshCookie(req, res);
      clearCanonicalSessionCookie(req, res);
      return res.status(503).json({ error: "Database unavailable" });
    }
    await setCanonicalSessionCookie(req, res, user);
    return res.json({ success: true });
  } catch {
    clearRefreshCookie(req, res);
    clearCanonicalSessionCookie(req, res);
    return res.status(500).json({ error: "خطأ في الخادم" });
  }
});

authRouter.post("/logout", async (req: Request, res: Response) => {
  try {
    const token = req.cookies?.[REFRESH_COOKIE_NAME];
    if (typeof token === "string" && token) await revokeSession(token);
  } finally {
    clearRefreshCookie(req, res);
    clearCanonicalSessionCookie(req, res);
  }
  return res.json({ success: true });
});

authRouter.post("/logout-all", async (req: Request, res: Response) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: "Unauthorized" });

    const token = authHeader.replace("Bearer ", "");
    const payload = await verifyAccessToken(token);
    if (!payload) return res.status(401).json({ error: "Invalid token" });

    await revokeAllUserSessions(payload.userId, getIp(req));
    return res.json({
      success: true,
      message: "تم تسجيل الخروج من جميع الأجهزة",
    });
  } catch {
    return res.status(500).json({ error: "خطأ في الخادم" });
  }
});

authRouter.get("/me", async (req: Request, res: Response) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: "Unauthorized" });

    const token = authHeader.replace("Bearer ", "");
    const payload = await verifyAccessToken(token);
    if (!payload)
      return res.status(401).json({ error: "Token expired or invalid" });

    const db = await getDb();
    if (!db) return res.status(503).json({ error: "Database unavailable" });

    const userRows = await db
      .select()
      .from(users)
      .where(eq(users.id, payload.userId))
      .limit(1);
    if (userRows.length === 0)
      return res.status(404).json({ error: "User not found" });

    const user = userRows[0];
    if (user.status !== "active")
      return res.status(403).json({ error: "Account disabled" });

    const isPlatformOwner = isPlatformOwnerIdentity({
      id: user.id,
      role: user.role,
    });
    const authorization = await resolveCurrentTenantPermissions({
      userId: user.id,
      role: user.role,
      tenantId: isPlatformOwner ? "platform" : user.tenantId || "default",
    });
    const permissions = authorization?.permissions ?? [];

    return res.json({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      tenantId: user.tenantId,
      permissions,
      isPlatformOwner,
      status: user.status,
    });
  } catch {
    return res.status(500).json({ error: "خطأ في الخادم" });
  }
});

authRouter.post("/check-access", async (req: Request, res: Response) => {
  try {
    const auth = req.headers.authorization;
    if (!auth?.startsWith("Bearer "))
      return res.status(401).json({ allowed: false });
    const payload = await verifyAccessToken(auth.slice(7));
    if (!payload) return res.status(401).json({ allowed: false });
    const route = typeof req.body?.route === "string" ? req.body.route : "";
    if (!route.startsWith("/")) return res.status(400).json({ allowed: false });
    const allowed = await checkRouteAccess(
      payload.role,
      route,
      payload.tenantId,
      payload.userId,
    );
    const authorization = await resolveCurrentTenantPermissions(payload);
    const permissions = authorization?.permissions ?? [];
    return res.json({
      allowed,
      permissions,
      role: authorization?.authorizationRole ?? "unresolved",
      isPlatformOwner: isPlatformOwnerIdentity({
        id: payload.userId,
        role: payload.role,
      }),
    });
  } catch {
    return res.status(500).json({ allowed: false });
  }
});

authRouter.get("/oauth/:provider", (req: Request, res: Response) => {
  const { provider } = req.params;
  const state = crypto.randomBytes(32).toString("hex");
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const nonce = crypto.randomBytes(32).toString("base64url");

  res.cookie(OAUTH_STATE_COOKIE, JSON.stringify({ state, codeVerifier, nonce, provider }), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600_000,
  });

  let authUrl: string;
  switch (provider) {
    case "google":
      if (!googleOAuth.isConfigured())
        return res
          .status(503)
          .json({
            error:
              "Google OAuth not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.",
          });
      authUrl = googleOAuth.getAuthUrl(state, codeVerifier);
      break;
    case "microsoft":
      if (!microsoftOAuth.isConfigured())
        return res
          .status(503)
          .json({
            error:
              "Microsoft OAuth not configured. Set MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET.",
          });
      authUrl = microsoftOAuth.getAuthUrl(state, codeVerifier, nonce);
      break;
    case "apple":
      if (!appleOAuth.isConfigured())
        return res
          .status(503)
          .json({
            error:
              "Apple Sign In not configured. Set APPLE_CLIENT_ID, APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY.",
          });
      authUrl = appleOAuth.getAuthUrl(state);
      break;
    default:
      return res.status(400).json({ error: "Unknown provider" });
  }

  return res.redirect(authUrl);
});

authRouter.get("/callback/:provider", async (req: Request, res: Response) => {
  try {
    const { provider } = req.params;
    const { code, state, error: oauthError } = req.query;

    if (oauthError) {
      return res.redirect("/?auth_error=provider_rejected");
    }

    const cookieData = req.cookies?.[OAUTH_STATE_COOKIE];
    if (!cookieData) return res.redirect("/?auth_error=invalid_state");

    const {
      state: savedState,
      codeVerifier,
      nonce,
      provider: savedProvider,
    } = JSON.parse(cookieData);
    res.clearCookie(OAUTH_STATE_COOKIE, { secure: true, sameSite: "lax", path: "/" });
    if (provider !== savedProvider)
      return res.redirect("/?auth_error=provider_mismatch");
    if (typeof state !== "string" || state !== savedState)
      return res.redirect("/?auth_error=state_mismatch");
    if (typeof code !== "string" || !code)
      return res.redirect("/?auth_error=missing_code");

    let userInfo: any;
    switch (provider) {
      case "google":
        userInfo = await googleOAuth.handleCallback(
          code as string,
          codeVerifier,
        );
        break;
      case "microsoft":
        userInfo = await microsoftOAuth.handleCallback(
          code,
          codeVerifier,
          nonce,
        );
        break;
      case "apple":
        userInfo = await appleOAuth.handleCallback(code as string);
        break;
      default:
        return res.redirect("/?auth_error=unknown_provider");
    }

    const db = await getDb();
    if (!db) return res.redirect("/?auth_error=db_unavailable");

    let userRows = await db
      .select()
      .from(users)
      .where(
        and(
          eq(users.oauthProvider, provider),
          eq(users.oauthProviderId, userInfo.providerId),
        ),
      )
      .limit(2);

    if (userRows.length > 1) {
      return res.redirect("/?auth_error=account_link_conflict");
    }

    if (userRows.length === 0) {
      userRows = await db
        .select()
        .from(users)
        .where(eq(users.email, userInfo.email))
        .limit(2);

      if (userRows.length === 0) {
        return res.redirect("/?auth_error=account_not_provisioned");
      }
      if (userRows.length !== 1) {
        return res.redirect("/?auth_error=account_link_conflict");
      }

      const candidate = userRows[0];
      if (candidate.status !== "active") {
        return res.redirect("/?auth_error=account_disabled");
      }
      if (!isEligibleForVerifiedOAuthLink(candidate)) {
        return res.redirect("/?auth_error=account_link_conflict");
      }

      const linkedRows = await db
        .update(users)
        .set({
          oauthProvider: provider,
          oauthProviderId: userInfo.providerId,
          lastSignedIn: new Date(),
        })
        .where(
          and(
            eq(users.id, candidate.id),
            eq(users.status, "active"),
            isNull(users.oauthProvider),
            isNull(users.oauthProviderId),
          ),
        )
        .returning();

      if (linkedRows.length !== 1) {
        return res.redirect("/?auth_error=account_link_conflict");
      }
      userRows = linkedRows;
    } else {
      const activeRows = await db
        .update(users)
        .set({ lastSignedIn: new Date() })
        .where(
          and(
            eq(users.id, userRows[0].id),
            eq(users.status, "active"),
          ),
        )
        .returning();
      if (activeRows.length !== 1) {
        return res.redirect("/?auth_error=account_disabled");
      }
      userRows = activeRows;
    }

    const user = userRows[0];

    const session = await createSession(
      user.id,
      getIp(req),
      req.headers["user-agent"],
    );

    await recordAuditEvent({
      userId: user.id,
      tenantId: user.tenantId,
      action: `oauth_login_${provider}`,
      entityType: "auth",
      ipAddress: getIp(req),
      auditStatus: "success",
    });

    setRefreshCookie(req, res, session.refreshToken);
    await setCanonicalSessionCookie(req, res, user);
    const postLoginPath = postLoginPathForIdentity({
      id: user.id,
      role: user.role,
    });
    return res.redirect(postLoginPath);
  } catch {
    console.error("[OAuth] Callback failed; details redacted");
    return res.redirect("/?auth_error=oauth_failed");
  }
});

authRouter.post("/callback/apple", async (req: Request, res: Response) => {
  req.query = { code: req.body.code, state: req.body.state };
  req.params = { provider: "apple" };
  return (authRouter as any).handle(req, res);
});

authRouter.get("/providers", (_req: Request, res: Response) => {
  return res.json({
    google: {
      configured: googleOAuth.isConfigured(),
      status: googleOAuth.isConfigured() ? "ready" : "configuration_required",
    },
    microsoft: {
      configured: microsoftOAuth.isConfigured(),
      status: microsoftOAuth.isConfigured()
        ? "ready"
        : "configuration_required",
    },
    apple: {
      configured: appleOAuth.isConfigured(),
      status: appleOAuth.isConfigured() ? "ready" : "configuration_required",
    },
  });
});

// Platform-wide statistics are a global-owner function. `admin + default tenant`
// is not an ownership proof and is deliberately insufficient.
authRouter.get("/stats", async (req: Request, res: Response) => {
  try {
    const auth = req.headers.authorization;
    if (!auth?.startsWith("Bearer "))
      return res.status(401).json({ error: "Unauthorized" });
    const payload = await verifyAccessToken(auth.slice(7));
    if (!payload) return res.status(401).json({ error: "Invalid token" });
    if (!isPlatformOwnerIdentity({ id: payload.userId, role: payload.role })) {
      return res.status(403).json({ error: "Platform owner access required" });
    }

    const db = await getDb();
    if (!db)
      return res.status(503).json({
        error: "Database unavailable",
        readiness: "UNAVAILABLE",
      });

    const { sql } = await import("drizzle-orm");
    const [userCount] = await db
      .select({ count: sql<number>`COUNT(*)` })
      .from(users);
    const { sessions: sessionsTable } = await import("../../drizzle/schema");
    const [sessionCount] = await db
      .select({ count: sql<number>`COUNT(*)` })
      .from(sessionsTable)
      .where(eq(sessionsTable.revoked, false));

    return res.json({
      users: userCount?.count || 0,
      activeSessions: sessionCount?.count || 0,
      uptime: process.uptime(),
      environment: process.env.NODE_ENV || "development",
    });
  } catch {
    console.error("[Auth] Platform statistics unavailable; details redacted");
    return res.status(503).json({
      error: "Platform statistics unavailable",
      readiness: "UNAVAILABLE",
    });
  }
});

authRouter.post("/forgot-password", async (req: Request, res: Response) => {
  const startedAt = Date.now();
  try {
    const email = normalizeEmail(req.body?.email);
    if (!email)
      return res.status(400).json({ error: "بريد إلكتروني صالح مطلوب" });
    const db = await getDb();
    if (!db) return res.status(503).json({ error: "Database unavailable" });
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.email, email), eq(users.status, "active")))
      .limit(1);

    // Delivery continues outside the response path. Both known and unknown
    // addresses therefore receive the same neutral response after the same
    // minimum delay; SMTP latency cannot become an account-enumeration oracle.
    if (rows.length === 1) {
      void requestOtp(email, "password_reset", getIp(req)).catch(() => {
        console.error("[Auth] Password reset delivery failed; details redacted");
      });
    }
    await waitForNeutralForgotPasswordResponse(startedAt);
    return res
      .status(202)
      .json({
        success: true,
        message: "إذا كان الحساب فعالاً فسيصلك رمز التحقق",
      });
  } catch {
    await waitForNeutralForgotPasswordResponse(startedAt);
    return res.status(500).json({ error: "خطأ في الخادم" });
  }
});

authRouter.get("/verify-cr", async (req: Request, res: Response) => {
  try {
    const cr = req.query.cr as string;
    if (!cr || !/^\d{10}$/.test(cr)) return res.json({ name: null });
    const db = await getDb();
    if (!db) return res.json({ name: null });
    const { tenants } = await import("../../drizzle/schema");
    const result = await db
      .select()
      .from(tenants)
      .where(eq(tenants.commercialRegNo, cr))
      .limit(1);
    if (result.length > 0)
      return res.json({ name: result[0].name, id: result[0].id });
    return res.json({ name: null });
  } catch {
    return res.json({ name: null });
  }
});


