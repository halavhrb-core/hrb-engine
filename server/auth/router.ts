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
import { createSession, refreshSession, revokeSession, revokeAllUserSessions, verifyAccessToken } from "./sessions";
import { googleOAuth, microsoftOAuth, appleOAuth } from "./oauth-adapters";
import { checkRouteAccess, getUserPermissions } from "./rbac";
import { isPlatformOwnerIdentity } from "./platformOwner";

export const authRouter = Router();

// ═══ Helper: get IP from request ═══
function getIp(req: Request): string {
  return (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.socket.remoteAddress || "";
}

const REFRESH_COOKIE_NAME = "hrb_refresh_token";
const REFRESH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function isSecureRequest(req: Request): boolean {
  const forwarded = req.headers["x-forwarded-proto"];
  const values = Array.isArray(forwarded) ? forwarded : forwarded?.split(",") || [];
  return req.protocol === "https" || values.some(value => value.trim().toLowerCase() === "https");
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

function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) ? normalized : null;
}

// ═══ Existing account login → Request OTP ═══
//
// A DEMO_USERS map used to sit here holding three plaintext passwords
// (admin123 / demo2026 / hrb2026), checked *before* the database was consulted,
// returning permissions: ["*"], one of them with role "owner", and all of them
// labelled tenantName "العميل اللوجستي". It issued an unsigned base64 token
// which the request context then accepted as a verified identity, completing a
// full authentication bypass that touched neither a signature nor the database.
//
// It is deleted outright rather than gated behind an environment flag. Its
// purpose was to make the UI look alive without a database, and that is exactly
// how a screen came to display the real client's company name while holding no
// real data — the failure the owner kept reporting as "you say it works and I
// see nothing of mine". A demo path that fabricates the production tenant's
// identity cannot coexist with a truthful platform, and an env flag is one
// misconfiguration away from reopening it in production.
//
// Regression coverage: server/auth/loginBypass.test.ts

authRouter.post("/login", async (req: Request, res: Response) => {
  try {
    const email = normalizeEmail(req.body?.email);
    if (!email) return res.status(400).json({ error: "بريد إلكتروني صالح مطلوب" });

    const db = await getDb();
    if (!db) return res.status(503).json({ error: "Database unavailable" });
    const rows = await db.select({ id: users.id }).from(users)
      .where(and(eq(users.email, email), eq(users.status, "active"))).limit(1);
    if (rows.length === 1) await requestOtp(email, "login", getIp(req));
    return res.status(202).json({ success: true, message: "إذا كان الحساب فعالاً فسيصلك رمز التحقق" });
  } catch (error) {
    console.error("[Auth] Login request failed:", error);
    return res.status(500).json({ error: "خطأ في الخادم" });
  }
});

// ═══ Verify login OTP → Create server session ═══
authRouter.post("/verify-otp", async (req: Request, res: Response) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
    if (!email || !/^\d{6}$/.test(code)) return res.status(400).json({ error: "البريد والرمز المكون من 6 أرقام مطلوبان" });
    const db = await getDb();
    if (!db) return res.status(503).json({ error: "Database unavailable" });
    const rows = await db.select().from(users)
      .where(and(eq(users.email, email), eq(users.status, "active"))).limit(2);
    if (rows.length !== 1) return res.status(401).json({ error: "بيانات الدخول غير صالحة" });
    const verification = await verifyOtp(email, code, "login", getIp(req));
    if (!verification.valid) return res.status(401).json({ error: verification.message });
    const user = rows[0];
    await db.update(users).set({ lastSignedIn: new Date() }).where(eq(users.id, user.id));
    const session = await createSession(user.id, getIp(req), req.headers["user-agent"]);
    setRefreshCookie(req, res, session.refreshToken);
    const permissions = await getUserPermissions(user.role, user.tenantId || "default");
    return res.json({
      success: true,
      accessToken: session.accessToken,
      user: { id: user.id, email: user.email, name: user.name, role: user.role, tenantId: user.tenantId, permissions },
    });
  } catch (error) {
    console.error("[Auth] OTP verification failed:", error);
    return res.status(500).json({ error: "خطأ في الخادم" });
  }
});

// ═══ Rotate Refresh Token from HttpOnly cookie ═══
authRouter.post("/refresh", async (req: Request, res: Response) => {
  try {
    const token = req.cookies?.[REFRESH_COOKIE_NAME];
    if (typeof token !== "string" || !token) return res.status(401).json({ error: "الجلسة منتهية" });
    const result = await refreshSession(token, getIp(req));
    if (!result) {
      clearRefreshCookie(req, res);
      return res.status(401).json({ error: "الجلسة منتهية" });
    }
    setRefreshCookie(req, res, result.refreshToken);
    return res.json({ success: true, accessToken: result.accessToken });
  } catch {
    clearRefreshCookie(req, res);
    return res.status(500).json({ error: "خطأ في الخادم" });
  }
});

// ═══ Logout current server session ═══
authRouter.post("/logout", async (req: Request, res: Response) => {
  try {
    const token = req.cookies?.[REFRESH_COOKIE_NAME];
    if (typeof token === "string" && token) await revokeSession(token);
  } finally {
    clearRefreshCookie(req, res);
  }
  return res.json({ success: true });
});

// ═══ Logout all devices ═══
authRouter.post("/logout-all", async (req: Request, res: Response) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: "Unauthorized" });

    const token = authHeader.replace("Bearer ", "");
    const payload = await verifyAccessToken(token);
    if (!payload) return res.status(401).json({ error: "Invalid token" });

    await revokeAllUserSessions(payload.userId, getIp(req));
    return res.json({ success: true, message: "تم تسجيل الخروج من جميع الأجهزة" });
  } catch {
    return res.status(500).json({ error: "خطأ في الخادم" });
  }
});

// ═══ Get current user + permissions ═══
authRouter.get("/me", async (req: Request, res: Response) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ error: "Unauthorized" });

    const token = authHeader.replace("Bearer ", "");
    const payload = await verifyAccessToken(token);
    if (!payload) return res.status(401).json({ error: "Token expired or invalid" });

    const db = await getDb();
    if (!db) return res.status(503).json({ error: "Database unavailable" });

    const userRows = await db.select().from(users).where(eq(users.id, payload.userId)).limit(1);
    if (userRows.length === 0) return res.status(404).json({ error: "User not found" });

    const user = userRows[0];
    if (user.status !== "active") return res.status(403).json({ error: "Account disabled" });

    const permissions = await getUserPermissions(user.role, user.tenantId || "default");

    return res.json({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      tenantId: user.tenantId,
      permissions,
      isPlatformOwner: isPlatformOwnerIdentity({ id: user.id, role: user.role }),
      status: user.status,
    });
  } catch {
    return res.status(500).json({ error: "خطأ في الخادم" });
  }
});

// ═══ Check route access using the canonical fail-closed RBAC map ═══
authRouter.post("/check-access", async (req: Request, res: Response) => {
  try {
    const auth = req.headers.authorization;
    if (!auth?.startsWith("Bearer ")) return res.status(401).json({ allowed: false });
    const payload = await verifyAccessToken(auth.slice(7));
    if (!payload) return res.status(401).json({ allowed: false });
    const route = typeof req.body?.route === "string" ? req.body.route : "";
    if (!route.startsWith("/")) return res.status(400).json({ allowed: false });
    const allowed = await checkRouteAccess(payload.role, route, payload.tenantId, payload.userId);
    const permissions = await getUserPermissions(payload.role, payload.tenantId);
    return res.json({
      allowed,
      permissions,
      role: payload.role,
      isPlatformOwner: isPlatformOwnerIdentity({ id: payload.userId, role: payload.role }),
    });
  } catch {
    return res.status(500).json({ allowed: false });
  }
});

// ═══ OAuth: Initiate ═══
authRouter.get("/oauth/:provider", (req: Request, res: Response) => {
  const { provider } = req.params;
  const state = crypto.randomBytes(32).toString("hex");
  const codeVerifier = crypto.randomBytes(32).toString("base64url");

  // Store state + verifier in cookie (short-lived)
  res.cookie("oauth_state", JSON.stringify({ state, codeVerifier, provider }), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: 600_000, // 10 min
  });

  let authUrl: string;
  switch (provider) {
    case "google":
      if (!googleOAuth.isConfigured()) return res.status(503).json({ error: "Google OAuth not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET." });
      authUrl = googleOAuth.getAuthUrl(state, codeVerifier);
      break;
    case "microsoft":
      if (!microsoftOAuth.isConfigured()) return res.status(503).json({ error: "Microsoft OAuth not configured. Set MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET." });
      authUrl = microsoftOAuth.getAuthUrl(state, codeVerifier);
      break;
    case "apple":
      if (!appleOAuth.isConfigured()) return res.status(503).json({ error: "Apple Sign In not configured. Set APPLE_CLIENT_ID, APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY." });
      authUrl = appleOAuth.getAuthUrl(state);
      break;
    default:
      return res.status(400).json({ error: "Unknown provider" });
  }

  return res.redirect(authUrl);
});

// ═══ OAuth: Callback ═══
authRouter.get("/callback/:provider", async (req: Request, res: Response) => {
  try {
    const { provider } = req.params;
    const { code, state, error: oauthError } = req.query;

    if (oauthError) {
      return res.redirect(`/?auth_error=${encodeURIComponent(oauthError as string)}`);
    }

    // Validate state
    const cookieData = req.cookies?.oauth_state;
    if (!cookieData) return res.redirect("/?auth_error=invalid_state");

    const { state: savedState, codeVerifier } = JSON.parse(cookieData);
    if (state !== savedState) return res.redirect("/?auth_error=state_mismatch");

    // Clear cookie
    res.clearCookie("oauth_state");

    let userInfo: any;
    switch (provider) {
      case "google":
        userInfo = await googleOAuth.handleCallback(code as string, codeVerifier);
        break;
      case "microsoft":
        userInfo = await microsoftOAuth.handleCallback(code as string, codeVerifier);
        break;
      case "apple":
        userInfo = await appleOAuth.handleCallback(code as string);
        break;
      default:
        return res.redirect("/?auth_error=unknown_provider");
    }

    // Find or create user
    const db = await getDb();
    if (!db) return res.redirect("/?auth_error=db_unavailable");

    let userRows = await db
      .select()
      .from(users)
      .where(and(eq(users.oauthProvider, provider), eq(users.oauthProviderId, userInfo.providerId)))
      .limit(1);

    if (userRows.length === 0) {
      // Check if email already exists
      userRows = await db.select().from(users).where(eq(users.email, userInfo.email)).limit(1);

      if (userRows.length > 0) {
        // Link OAuth to existing account
        await db
          .update(users)
          .set({ oauthProvider: provider, oauthProviderId: userInfo.providerId, lastSignedIn: new Date() })
          .where(eq(users.id, userRows[0].id));
      } else {
        return res.redirect("/?auth_error=account_not_provisioned");
      }
    } else {
      await db.update(users).set({ lastSignedIn: new Date() }).where(eq(users.id, userRows[0].id));
    }

    const user = userRows[0];
    if (user.status !== "active") {
      return res.redirect("/?auth_error=account_disabled");
    }

    // Create session
    const session = await createSession(user.id, getIp(req), req.headers["user-agent"]);

    // Audit
    await recordAuditEvent({
      userId: user.id,
      tenantId: user.tenantId,
      action: `oauth_login_${provider}`,
      entityType: "auth",
      ipAddress: getIp(req),
      auditStatus: "success",
    });

    setRefreshCookie(req, res, session.refreshToken);
    return res.redirect("/?auth=success");
  } catch (e: any) {
    console.error(`[OAuth] Callback error (${req.params.provider}):`, e);
    return res.redirect(`/?auth_error=${encodeURIComponent(e.message || "oauth_failed")}`);
  }
});

// ═══ OAuth: Apple POST callback (form_post response_mode) ═══
authRouter.post("/callback/apple", async (req: Request, res: Response) => {
  // Apple uses form_post, so code comes in body
  req.query = { code: req.body.code, state: req.body.state };
  // Reuse GET handler logic
  const { provider } = { provider: "apple" };
  req.params = { provider };
  // Forward to GET handler
  return (authRouter as any).handle(req, res);
});

// ═══ OAuth: Provider status ═══
authRouter.get("/providers", (_req: Request, res: Response) => {
  return res.json({
    google: { configured: googleOAuth.isConfigured(), status: googleOAuth.isConfigured() ? "ready" : "configuration_required" },
    microsoft: { configured: microsoftOAuth.isConfigured(), status: microsoftOAuth.isConfigured() ? "ready" : "configuration_required" },
    apple: { configured: appleOAuth.isConfigured(), status: appleOAuth.isConfigured() ? "ready" : "configuration_required" },
  });
});

// ═══ Platform Stats (real data from DB) ═══
authRouter.get("/stats", async (req: Request, res: Response) => {
  try {
    const auth = req.headers.authorization;
    if (!auth?.startsWith("Bearer ")) return res.status(401).json({ error: "Unauthorized" });
    const payload = await verifyAccessToken(auth.slice(7));
    if (!payload) return res.status(401).json({ error: "Invalid token" });
    if (payload.role !== "admin" || payload.tenantId !== "default") {
      return res.status(403).json({ error: "Platform owner access required" });
    }

    const db = await getDb();
    if (!db) return res.json({ users: 0, sessions: 0, tenants: 0, uptime: "N/A" });

    const { sql } = await import("drizzle-orm");
    const [userCount] = await db.select({ count: sql<number>`COUNT(*)` }).from(users);
    const { sessions: sessionsTable } = await import("../../drizzle/schema");
    const [sessionCount] = await db.select({ count: sql<number>`COUNT(*)` }).from(sessionsTable).where(eq(sessionsTable.revoked, false));

    return res.json({
      users: userCount?.count || 0,
      activeSessions: sessionCount?.count || 0,
      uptime: process.uptime(),
      environment: process.env.NODE_ENV || "development",
    });
  } catch {
    return res.json({ users: 0, activeSessions: 0, uptime: 0, environment: "unknown" });
  }
});

// ═══ Forgot Password → Request OTP for an existing active account ═══
authRouter.post("/forgot-password", async (req: Request, res: Response) => {
  try {
    const email = normalizeEmail(req.body?.email);
    if (!email) return res.status(400).json({ error: "بريد إلكتروني صالح مطلوب" });
    const db = await getDb();
    if (!db) return res.status(503).json({ error: "Database unavailable" });
    const rows = await db.select({ id: users.id }).from(users)
      .where(and(eq(users.email, email), eq(users.status, "active"))).limit(1);
    if (rows.length === 1) await requestOtp(email, "password_reset", getIp(req));
    return res.status(202).json({ success: true, message: "إذا كان الحساب فعالاً فسيصلك رمز التحقق" });
  } catch {
    return res.status(500).json({ error: "خطأ في الخادم" });
  }
});

// ═══ Verify Commercial Registration ═══
authRouter.get("/verify-cr", async (req: Request, res: Response) => {
  try {
    const cr = req.query.cr as string;
    if (!cr || !/^\d{10}$/.test(cr)) return res.json({ name: null });
    const db = await getDb();
    if (!db) return res.json({ name: null });
    const { tenants } = await import("../../drizzle/schema");
    const result = await db.select().from(tenants).where(eq(tenants.commercialRegNo, cr)).limit(1);
    if (result.length > 0) return res.json({ name: result[0].name, id: result[0].id });
    return res.json({ name: null });
  } catch {
    return res.json({ name: null });
  }
});
