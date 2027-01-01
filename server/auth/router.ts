import { registerOwnerAiGateway } from "./ownerAiGateway";
import { registerOwnerMail } from "./ownerMail";
/**
 * Auth API Router — Express routes for OAuth callbacks and direct auth endpoints.
 * tRPC handles the session-based auth, this handles OAuth redirects and OTP.
 */
import { Router, Request, Response } from "express";
import { recordAuditEvent } from "./auditRecorder";
import crypto from "crypto";
import { eq, and, isNull, sql } from "drizzle-orm";
import { getDb } from "../db";
import { users } from "../../drizzle/schema";
import { startPhone, finishPhone, phoneReady } from "./phoneLogin";
import { normalizeSaudiMobile } from "./phoneProvider";
import { requestOtp, verifyOtp } from "./otp";
import { canIssueMail, MAIL_UNAVAILABLE } from "./mailDelivery";
import { isMadarOwnerAccount } from "./platformOwner";
import {
  createSession,
  refreshSession,
  revokeSession,
  revokeAllUserSessions,
  verifyAccessToken,
} from "./sessions";
import { identityClientId, registerGoogleIdentity } from "./googleIdentity";
import { finishGoogleSignup } from "../_core/googleSignupRoutes";
import { microsoftLoginConfigured } from "../_core/microsoftOAuth";
import { googleOAuth, appleOAuth, type OAuthUserInfo } from "./oauth-adapters";
import { checkRouteAccess, getUserPermissions } from "./rbac";
import { isPlatformOwnerIdentity, postLoginPathForIdentity } from "./platformOwner";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { getSessionCookieOptions } from "../_core/cookies";
import { sdk } from "../_core/sdk";

export const authRouter = Router();
registerOwnerMail(authRouter);
registerOwnerAiGateway(authRouter);

function getIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || "";
}

const REFRESH_COOKIE_NAME = "hrb_refresh_token";
const REFRESH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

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
  primaryLogin = false,
): Promise<void> {
  const token = await sdk.createSessionToken(user.openId, {
    name: user.name ?? "HRB user",
    primaryLogin,
    expiresInMs: ONE_YEAR_MS,
  });
  res.cookie(COOKIE_NAME, token, {
    ...getSessionCookieOptions(req),
    maxAge: ONE_YEAR_MS,
  });
}

function clearCanonicalSessionCookie(req: Request, res: Response): void {
  res.clearCookie(COOKIE_NAME, getSessionCookieOptions(req));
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

    res.set("Cache-Control", "no-store");
    if (!canIssueMail(email)) return res.status(503).json(MAIL_UNAVAILABLE);
    const db = await getDb();
    if (!db) return res.status(503).json({ error: "Database unavailable" });
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.email, email), eq(users.status, "active")))
      .limit(2);
    if (rows.length === 1 && !isMadarOwnerAccount(rows[0].id)) await requestOtp(email, "login", getIp(req));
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
    if (rows.length !== 1 || isMadarOwnerAccount(rows[0].id))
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
    await setCanonicalSessionCookie(req, res, user, true);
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

// A binding is only accepted from a fresh primary sign-in. Neither a user ID
// in the request nor a refreshed, SMS-only or pre-upgrade cookie is sufficient.
function phoneRoute(link: boolean, verify: boolean) {
  return async (req: Request, res: Response) => {
    res.set("Cache-Control", "no-store");
    try {
      const appUrl = process.env.PUBLIC_APP_URL || process.env.APP_URL;
      if (!appUrl || !req.is("application/json") || req.get("origin") !== new URL(appUrl).origin)
        return res.status(403).json({ error: "ORIGIN_DENIED" });
      const channel = req.body?.channel === undefined ? "sms" : req.body.channel;
      if (channel !== "sms" && channel !== "whatsapp")
        return res.status(400).json({ error: "INVALID_DELIVERY_CHANNEL" });
      if (!await phoneReady(channel)) return res.status(503).json({ error: "PHONE_UNAVAILABLE" });
      const phone = normalizeSaudiMobile(req.body?.phone);
      if (!phone) return res.status(400).json({ error: "INVALID_PHONE" });
      const db = await getDb();
      if (!db) return res.status(503).json({ error: "PHONE_UNAVAILABLE" });
      let linkUserId: number | undefined;
      if (link) {
        const auth = await sdk.verifySession(req.cookies?.[COOKIE_NAME], true);
        if (!auth) return res.status(403).json({ error: "REAUTH_REQUIRED" });
        const [account] = await db.select({ id: users.id }).from(users).where(and(
          eq(users.openId, auth.openId), eq(users.role, "user"), eq(users.status, "active"),
        )).limit(1);
        if (!account) return res.status(403).json({ error: "REAUTH_REQUIRED" });
        linkUserId = account.id;
      }
      if (!verify) {
        const challenge = channel === "whatsapp"
          ? await startPhone(phone, getIp(req), linkUserId, "whatsapp")
          : await startPhone(phone, getIp(req), linkUserId);
        return res.status(202).json({ challenge });
      }
      const userId = await finishPhone(phone, req.body?.challenge, req.body?.code, getIp(req), linkUserId, channel);
      if (!userId || (link && userId !== linkUserId))
        return res.status(401).json({ error: "INVALID_CHALLENGE" });
      const [user] = await db.select().from(users).where(and(
        eq(users.id, userId), eq(users.status, "active"), eq(users.role, "user"),
      )).limit(1);
      if (!user) return res.status(401).json({ error: "INVALID_CHALLENGE" });
      await recordAuditEvent({
        userId, tenantId: user.tenantId, action: link ? "phone_link" : "phone_login",
        entityType: "auth", auditStatus: "success",
      });
      if (link) return res.json({ success: true });
      const session = await createSession(userId, getIp(req), req.headers["user-agent"]);
      await db.update(users).set({ lastSignedIn: new Date() }).where(eq(users.id, userId));
      await setCanonicalSessionCookie(req, res, user);
      setRefreshCookie(req, res, session.refreshToken);
      return res.json({ success: true, redirectTo: postLoginPathForIdentity(user) });
    } catch {
      return res.status(503).json({ error: "PHONE_UNAVAILABLE" });
    }
  };
}

authRouter.post("/phone/request", phoneRoute(false, false));
authRouter.post("/phone/verify", phoneRoute(false, true));
authRouter.post("/phone/link/request", phoneRoute(true, false));
authRouter.post("/phone/link/verify", phoneRoute(true, true));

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

// An OAuth redirect comes from another site. Bind its destination to our
// configured origin and the initiating cookie, not the browser's Origin header.
function googleLoginOrigin(req: Request) {
  const host = req.get("host")?.toLowerCase();
  if (!host || !googleOAuth.loginOrigin) return "";
  const expected = new URL(googleOAuth.loginOrigin);
  const protocol = isSecureRequest(req) ? "https:" : "http:";
  return protocol === expected.protocol && host === expected.host ? expected.origin : "";
}

authRouter.get("/oauth/:provider", (req: Request, res: Response) => {
  const { provider } = req.params;
  const state = crypto.randomBytes(32).toString("hex");
  const codeVerifier = crypto.randomBytes(32).toString("base64url");

  const origin = provider === "google" ? googleLoginOrigin(req) : undefined;
  if (provider === "google" && identityClientId() && !googleOAuth.isConfigured()) {
    if (!origin) return res.status(403).json({ error: "ORIGIN_DENIED" });
    return res.set("Cache-Control", "no-store").redirect(302, "/login?provider=google");
  }
  if (provider === "google" && googleOAuth.isConfigured() && !origin)
    return res.status(403).json({ error: "ORIGIN_DENIED" });
  res.cookie("oauth_state", JSON.stringify({ state, codeVerifier, provider, origin }), {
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
      // The signed Microsoft transaction is handled by registerMicrosoftOAuthRoutes.
      return res.status(404).end();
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

    const { state: savedState, provider: savedProvider, origin, codeVerifier } = JSON.parse(cookieData);
    if (typeof state !== "string" || !state || state !== savedState || provider !== savedProvider ||
        (provider === "google" && (!origin || origin !== googleLoginOrigin(req) ||
          typeof codeVerifier !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(codeVerifier) ||
          typeof code !== "string" || !code)))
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
        return res.redirect("/login?auth_error=invalid_state");
      case "apple":
        userInfo = await appleOAuth.handleCallback(code as string);
        break;
      default:
        return res.redirect("/?auth_error=unknown_provider");
    }

    return res.redirect(await finishOAuthLogin(req, res, provider, userInfo));
  } catch {
    console.error("[OAuth] Callback failed; details redacted");
    return res.redirect("/?auth_error=oauth_failed");
  }
});

async function finishOAuthLogin(
  req: Request, res: Response, provider: string, userInfo: OAuthUserInfo,
): Promise<string> {
  const db = await getDb();
  if (!db) return "/?auth_error=db_unavailable";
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
  if (userRows.length > 1)
    return "/?auth_error=account_not_provisioned";
  if (provider === "google" && userRows.length === 0) {
    const email = normalizeEmail(userInfo.email);
    if (!email || userInfo.googleAuthoritativeEmail !== true)
      return "/?auth_error=account_not_provisioned";
    const address = sql`lower(trim(${users.email})) = ${email}`;
    const matches = await db.select().from(users).where(address).limit(2);
    const first = matches[0];
    if (matches.length !== 1 || first.status !== "active" || isPlatformOwnerIdentity(first) ||
        first.oauthProvider !== null || first.oauthProviderId !== null)
      return "/?auth_error=account_not_provisioned";
    // Compare and set so a concurrent provider link or suspension wins.
    userRows = await db.update(users).set({
      oauthProvider: "google", oauthProviderId: userInfo.providerId, lastSignedIn: new Date(),
    }).where(and(
      eq(users.id, first.id), eq(users.status, "active"), address,
      isNull(users.oauthProvider), isNull(users.oauthProviderId),
    )).returning();
    if (userRows.length !== 1)
      return "/?auth_error=account_not_provisioned";
  } else if (provider === "google") {
    if (userRows[0].status !== "active")
      return "/?auth_error=account_disabled";
    userRows = await db.update(users).set({ lastSignedIn: new Date() }).where(and(
      eq(users.id, userRows[0].id), eq(users.status, "active"),
      eq(users.oauthProvider, "google"), eq(users.oauthProviderId, userInfo.providerId),
    )).returning();
    if (userRows.length !== 1)
      return "/?auth_error=account_not_provisioned";
  } else {
    // A different provider may never claim an existing account by email.
    if (!userRows.length || userRows[0].status !== "active" || isPlatformOwnerIdentity(userRows[0]))
      return "/?auth_error=account_not_provisioned";
    await db.update(users).set({ lastSignedIn: new Date() }).where(eq(users.id, userRows[0].id));
  }
  const user = userRows[0];
  if (user.status !== "active") {
    return "/?auth_error=account_disabled";
  }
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
  await setCanonicalSessionCookie(req, res, user, true);
  const postLoginPath = postLoginPathForIdentity({
    id: user.id,
    role: user.role,
  });
  return postLoginPath;
}

registerGoogleIdentity(authRouter,
  (req, res, identity) => finishOAuthLogin(req, res, "google", identity),
  finishGoogleSignup,
);

authRouter.post("/callback/apple", async (req: Request, res: Response) => {
  req.query = { code: req.body.code, state: req.body.state };
  req.params = { provider: "apple" };
  return (authRouter as any).handle(req, res);
});

authRouter.get("/providers", async (_req: Request, res: Response) => {
  const microsoftReady = await microsoftLoginConfigured();
  const identity = !!identityClientId();
  const googleReady = identity || googleOAuth.isConfigured();
  res.set("Cache-Control", "no-store");
  return res.json({
    google: {
      configured: googleReady,
      mode: identity ? "identity" : googleReady ? "oauth" : null,
      status: googleReady ? "ready" : "configuration_required",
    },
    microsoft: {
      configured: microsoftReady,
      status: microsoftReady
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
    res.set("Cache-Control", "no-store");
    if (!canIssueMail(email)) return res.status(503).json(MAIL_UNAVAILABLE);
    const db = await getDb();
    if (!db) return res.status(503).json({ error: "Database unavailable" });
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.email, email), eq(users.status, "active")))
      .limit(2);
    if (rows.length === 1 && !isMadarOwnerAccount(rows[0].id))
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
    res.set("Cache-Control", "no-store");
    const cr = req.query.cr;
    if (typeof cr !== "string" || !/^\d{10}$/.test(cr)) return res.json({ name: null });
    // Only confirm the signed-in subscriber's own record. This local check
    // is not a public lookup service or evidence from a government provider.
    const actor = await sdk.authenticateRequest(req);
    const tenantId = actor.tenantId?.trim();
    if (actor.isCron || actor.status !== "active" || isPlatformOwnerIdentity(actor) ||
        !tenantId || /^(platform|default|1)$/i.test(tenantId)) return res.json({ name: null });
    const db = await getDb();
    if (!db) return res.json({ name: null });
    const { tenants } = await import("../../drizzle/schema");
    const result = await db
      .select({ id: tenants.id, name: tenants.name })
      .from(tenants)
      .where(and(eq(tenants.id, tenantId), eq(tenants.isActive, true), eq(tenants.commercialRegNo, cr)))
      .limit(1);
    if (result.length > 0)
      return res.json({ name: result[0].name, id: result[0].id });
    return res.json({ name: null });
  } catch {
    return res.json({ name: null });
  }
});
