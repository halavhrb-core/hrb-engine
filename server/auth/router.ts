/**
 * Auth API Router — Express routes for OAuth callbacks and direct auth endpoints.
 * tRPC handles the session-based auth, this handles OAuth redirects and OTP.
 */
import { Router, Request, Response } from "express";
import { recordAuditEvent } from "./auditRecorder";
import crypto from "crypto";
import { eq, and } from "drizzle-orm";
import { getDb } from "../db";
import { users } from "../../drizzle/schema";
import { requestOtp, verifyOtp } from "./otp";
import {
  refreshSession,
  listActiveUserSessions,
  revokeUserSession,
  revokeAllUserSessions,
  verifyAccessToken,
} from "./sessions";
import {
  clearBrowserSessionCookies,
  issueBrowserSession,
  requestAccessToken,
  requestRefreshToken,
  setBrowserSessionCookies,
  terminateBrowserSession,
} from "./browserSession";
import { googleOAuth, microsoftOAuth, appleOAuth } from "./oauth-adapters";
import { checkRouteAccess, getUserPermissions } from "./rbac";
import { isPlatformOwnerIdentity, postLoginPathForIdentity } from "./platformOwner";
import { validSessionTarget } from "./sessionManagementPolicy";

export const authRouter = Router();

function getIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || "";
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
    await issueBrowserSession(req, res, user.id);
    const permissions = await getUserPermissions(
      user.role,
      user.tenantId || "default",
    );
    const identity = { id: user.id, role: user.role };
    const isPlatformOwner = isPlatformOwnerIdentity(identity);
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
    const token = requestRefreshToken(req);
    if (!token) return res.status(401).json({ error: "الجلسة منتهية" });
    const userAgent = req.headers["user-agent"];
    const result = await refreshSession(
      token,
      getIp(req),
      typeof userAgent === "string" ? userAgent : undefined,
    );
    if (!result) {
      clearBrowserSessionCookies(req, res);
      return res.status(401).json({ error: "الجلسة منتهية" });
    }
    setBrowserSessionCookies(req, res, result);
    return res.json({ success: true });
  } catch {
    clearBrowserSessionCookies(req, res);
    return res.status(500).json({ error: "خطأ في الخادم" });
  }
});

authRouter.post("/logout", async (req: Request, res: Response) => {
  const termination = await terminateBrowserSession(req, res);
  return res.status(termination.retryRequired ? 503 : 200).json({
    success: !termination.retryRequired,
    localLogout: termination.localCookiesCleared,
    serverRefreshRevocation: termination.serverRefreshRevocation,
    retryRequired: termination.retryRequired,
  });
});


authRouter.get("/sessions", async (req: Request, res: Response) => {
  try {
    const token = requestAccessToken(req);
    if (!token) return res.status(401).json({ error: "Unauthorized" });
    const payload = await verifyAccessToken(token);
    if (!payload) return res.status(401).json({ error: "Invalid token" });
    const activeSessions = await listActiveUserSessions(
      payload.userId,
      payload.tenantId,
      payload.sid,
    );
    return res.json({ sessions: activeSessions });
  } catch {
    return res.status(503).json({ error: "Session inventory unavailable" });
  }
});

authRouter.post("/sessions/revoke", async (req: Request, res: Response) => {
  try {
    const token = requestAccessToken(req);
    if (!token) return res.status(401).json({ error: "Unauthorized" });
    const payload = await verifyAccessToken(token);
    if (!payload) return res.status(401).json({ error: "Invalid token" });
    const targetSessionId = validSessionTarget(req.body?.sessionId);
    if (!targetSessionId) return res.status(400).json({ error: "Valid sessionId required" });
    const result = await revokeUserSession(
      payload.userId,
      payload.tenantId,
      payload.sid,
      targetSessionId,
      getIp(req),
    );
    if (!result.revoked) return res.status(404).json({ error: "Active session not found" });
    if (result.current) clearBrowserSessionCookies(req, res);
    return res.json({
      success: true,
      revokedSessionId: targetSessionId,
      currentSessionRevoked: result.current,
    });
  } catch {
    return res.status(503).json({ error: "Session revocation unavailable" });
  }
});

authRouter.post("/logout-all", async (req: Request, res: Response) => {
  try {
    const token = requestAccessToken(req);
    if (!token) return res.status(401).json({ error: "Unauthorized" });
    const payload = await verifyAccessToken(token);
    if (!payload) return res.status(401).json({ error: "Invalid token" });
    const revokedSessions = await revokeAllUserSessions(payload.userId, getIp(req));
    clearBrowserSessionCookies(req, res);
    return res.json({
      success: true,
      revokedSessions,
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

    const permissions = await getUserPermissions(
      user.role,
      user.tenantId || "default",
    );

    return res.json({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      tenantId: user.tenantId,
      permissions,
      isPlatformOwner: isPlatformOwnerIdentity({
        id: user.id,
        role: user.role,
      }),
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
    const permissions = await getUserPermissions(
      payload.role,
      payload.tenantId,
    );
    return res.json({
      allowed,
      permissions,
      role: payload.role,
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

  res.cookie("oauth_state", JSON.stringify({ state, codeVerifier, provider }), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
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
      authUrl = microsoftOAuth.getAuthUrl(state, codeVerifier);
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

    const cookieData = req.cookies?.oauth_state;
    if (!cookieData) return res.redirect("/?auth_error=invalid_state");

    const { state: savedState, codeVerifier } = JSON.parse(cookieData);
    if (state !== savedState)
      return res.redirect("/?auth_error=state_mismatch");
    res.clearCookie("oauth_state");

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
          code as string,
          codeVerifier,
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
      .limit(1);

    if (userRows.length === 0) {
      userRows = await db
        .select()
        .from(users)
        .where(eq(users.email, userInfo.email))
        .limit(1);

      if (userRows.length > 0) {
        await db
          .update(users)
          .set({
            oauthProvider: provider,
            oauthProviderId: userInfo.providerId,
            lastSignedIn: new Date(),
          })
          .where(eq(users.id, userRows[0].id));
      } else {
        return res.redirect("/?auth_error=account_not_provisioned");
      }
    } else {
      await db
        .update(users)
        .set({ lastSignedIn: new Date() })
        .where(eq(users.id, userRows[0].id));
    }

    const user = userRows[0];
    if (user.status !== "active") {
      return res.redirect("/?auth_error=account_disabled");
    }

    await issueBrowserSession(req, res, user.id);

    await recordAuditEvent({
      userId: user.id,
      tenantId: user.tenantId,
      action: `oauth_login_${provider}`,
      entityType: "auth",
      ipAddress: getIp(req),
      auditStatus: "success",
    });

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
    if (rows.length === 1)
      await requestOtp(email, "password_reset", getIp(req));
    return res
      .status(202)
      .json({
        success: true,
        message: "إذا كان الحساب فعالاً فسيصلك رمز التحقق",
      });
  } catch {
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