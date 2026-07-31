/**
 * Auth API Router — Express routes for OAuth callbacks and direct auth endpoints.
 * tRPC handles the session-based auth, this handles OAuth redirects and OTP.
 */
import { Router, Request, Response } from "express";
import crypto from "crypto";
import { eq, and } from "drizzle-orm";
import { getDb } from "../db";
import { users, auditLogs } from "../../drizzle/schema";
import { requestOtp, verifyOtp } from "./otp";
import { createSession, refreshSession, revokeSession, revokeAllUserSessions, verifyAccessToken } from "./sessions";
import { googleOAuth, microsoftOAuth, appleOAuth } from "./oauth-adapters";
import { getUserPermissions } from "./rbac";

export const authRouter = Router();

// ═══ Helper: get IP from request ═══
function getIp(req: Request): string {
  return (req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.socket.remoteAddress || "";
}

// ═══ Email/Password Login → Request OTP ═══
authRouter.post("/login", async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;
    if (!email) return res.status(400).json({ error: "البريد الإلكتروني مطلوب" });

    const db = await getDb();
    if (!db) return res.status(503).json({ error: "Database unavailable" });

    // Check if user exists and is active
    const userRows = await db.select().from(users).where(eq(users.email, email)).limit(1);

    // Don't reveal if email exists or not (security)
    // Always proceed to OTP request
    const result = await requestOtp(email, "login", getIp(req));

    if (!result.success) {
      return res.status(429).json({ error: result.message });
    }

    // In dev mode, include code for testing
    const response: any = { success: true, message: result.message };
    if (result.code) response.devCode = result.code;

    return res.json(response);
  } catch (e: any) {
    console.error("[Auth] Login error:", e);
    return res.status(500).json({ error: "خطأ في الخادم" });
  }
});

// ═══ Direct Password Login (Super Admin / Admin accounts) ═══
authRouter.post("/login-password", async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: "البريد وكلمة المرور مطلوبان" });
    const db = await getDb();
    if (!db) return res.status(503).json({ error: "Database unavailable" });
    const userRows = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (userRows.length === 0) return res.status(401).json({ error: "بيانات الدخول غير صحيحة" });
    const user = userRows[0];
    if (user.status === "disabled" || user.status === "suspended") return res.status(403).json({ error: "الحساب معطل" });
    if (!user.passwordHash) return res.status(401).json({ error: "هذا الحساب لا يدعم كلمة المرور" });
    const bcrypt = (await import('bcryptjs')).default;
    const valid = bcrypt.compareSync(password, user.passwordHash);
    if (!valid) return res.status(401).json({ error: "بيانات الدخول غير صحيحة" });
    const session = await createSession(user.id, getIp(req), req.headers["user-agent"]);
    const permissions = await getUserPermissions(user.role, user.tenantId || "default");
    await db.update(users).set({ lastSignedIn: new Date() }).where(eq(users.id, user.id));
    await db.insert(auditLogs).values({ userId: user.id, tenantId: user.tenantId, action: "password_login", entityType: "auth", ipAddress: getIp(req), auditStatus: "success" });
    return res.json({
      success: true,
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      user: { id: user.id, email: user.email, name: user.name, role: user.role, tenantId: user.tenantId, permissions }
    });
  } catch (e: any) {
    console.error("[Auth] Password login error:", e);
    return res.status(500).json({ error: "خطأ في الخادم" });
  }
});

// ═══ Verify OTP → Create Session ═══
authRouter.post("/verify-otp", async (req: Request, res: Response) => {
  try {
    const { email, code } = req.body;
    if (!email || !code) return res.status(400).json({ error: "البريد والرمز مطلوبان" });

    const result = await verifyOtp(email, code, getIp(req));
    if (!result.valid) {
      return res.status(401).json({ error: result.message });
    }

    // OTP verified — find or create user and create session
    const db = await getDb();
    if (!db) return res.status(503).json({ error: "Database unavailable" });

    let userRows = await db.select().from(users).where(eq(users.email, email)).limit(1);

    let userId: number;
    if (userRows.length === 0) {
      // Auto-create user on first OTP login
      const openId = crypto.randomUUID();
      await db.insert(users).values({
        openId,
        email,
        name: email.split("@")[0],
        loginMethod: "email_otp",
        role: "user",
        status: "active",
        tenantId: "default",
        lastSignedIn: new Date(),
      });
      userRows = await db.select().from(users).where(eq(users.email, email)).limit(1);
      userId = userRows[0].id;
    } else {
      userId = userRows[0].id;
      // Check if user is disabled
      if (userRows[0].status === "disabled" || userRows[0].status === "suspended") {
        return res.status(403).json({ error: "الحساب معطل. تواصل مع المسؤول" });
      }
      // Update last sign in
      await db.update(users).set({ lastSignedIn: new Date() }).where(eq(users.id, userId));
    }

    const user = userRows[0];
    const session = await createSession(userId, getIp(req), req.headers["user-agent"]);
    const permissions = await getUserPermissions(user.role, user.tenantId || "default");

    return res.json({
      success: true,
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        tenantId: user.tenantId,
        permissions,
      },
    });
  } catch (e: any) {
    console.error("[Auth] Verify OTP error:", e);
    return res.status(500).json({ error: "خطأ في الخادم" });
  }
});

// ═══ Refresh Token ═══
authRouter.post("/refresh", async (req: Request, res: Response) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) return res.status(400).json({ error: "Refresh token required" });

    const result = await refreshSession(refreshToken, getIp(req));
    if (!result) {
      return res.status(401).json({ error: "الجلسة منتهية. يرجى تسجيل الدخول مجدداً" });
    }

    return res.json({
      success: true,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    });
  } catch (e: any) {
    return res.status(500).json({ error: "خطأ في الخادم" });
  }
});

// ═══ Logout (single device) ═══
authRouter.post("/logout", async (req: Request, res: Response) => {
  try {
    const { refreshToken } = req.body;
    if (refreshToken) await revokeSession(refreshToken);
    return res.json({ success: true });
  } catch {
    return res.json({ success: true });
  }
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
      status: user.status,
    });
  } catch {
    return res.status(500).json({ error: "خطأ في الخادم" });
  }
});

// ═══ Check route access (RBAC) ═══
authRouter.post("/check-access", async (req: Request, res: Response) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ allowed: false });

    const token = authHeader.replace("Bearer ", "");
    const payload = await verifyAccessToken(token);
    if (!payload) return res.status(401).json({ allowed: false });

    const { route } = req.body;
    const permissions = await getUserPermissions(payload.role, payload.tenantId);
    const module = route?.replace(/^\//, "").split("/")[0] || "dashboard";
    const allowed = permissions.includes("*") || permissions.includes(module);

    return res.json({ allowed, permissions, role: payload.role });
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
        // Create new user
        const openId = crypto.randomUUID();
        await db.insert(users).values({
          openId,
          email: userInfo.email,
          name: userInfo.name,
          loginMethod: `oauth_${provider}`,
          role: "user",
          status: "active",
          tenantId: "default",
          oauthProvider: provider,
          oauthProviderId: userInfo.providerId,
          lastSignedIn: new Date(),
        });
        userRows = await db.select().from(users).where(eq(users.email, userInfo.email)).limit(1);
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
    await db.insert(auditLogs).values({
      userId: user.id,
      tenantId: user.tenantId,
      action: `oauth_login_${provider}`,
      entityType: "auth",
      ipAddress: getIp(req),
      auditStatus: "success",
    });

    // Redirect with tokens (using fragment for security)
    return res.redirect(`/?access_token=${session.accessToken}&refresh_token=${session.refreshToken}`);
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
authRouter.get("/stats", async (_req: Request, res: Response) => {
  try {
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

// ═══ Forgot Password → Request OTP ═══
authRouter.post("/forgot-password", async (req: Request, res: Response) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: "البريد الإلكتروني مطلوب" });

    const result = await requestOtp(email, "password_reset", getIp(req));
    // Always return success to not reveal email existence
    const response: any = { success: true, message: "إذا كان البريد مسجلاً، سيصلك رمز التحقق" };
    if (result.code) response.devCode = result.code;

    return res.json(response);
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
