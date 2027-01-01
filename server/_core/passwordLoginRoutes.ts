import { microsoftLoginConfigured } from "./microsoftOAuth";
import type { Express, Request, Response } from "express";
import { sql } from "drizzle-orm";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { getSessionCookieOptions } from "./cookies";
import { sdk } from "./sdk";
import {
  attemptPasswordLogin,
  LOCKOUT_MINUTES,
  MAX_FAILED_ATTEMPTS,
  MIN_PASSWORD_LENGTH,
  setPassword,
} from "./passwordCredential";
import { phoneReady } from "../auth/phoneLogin";
import { verifyOtp, isSmtpConfigured } from "../auth/otp";
import { isMadarOwnerAccount, isPlatformOwnerIdentity, postLoginPathForIdentity } from "../auth/platformOwner";
import * as db from "../db";

const ATTEMPTS_PER_IP = 20;
const IP_WINDOW_MS = 10 * 60 * 1000;
const ipAttempts = new Map<string, { count: number; resetAt: number }>();

function throttleByIp(req: Request): boolean {
  const ip = req.ip ?? "unknown";
  const now = Date.now();
  const entry = ipAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    ipAttempts.set(ip, { count: 1, resetAt: now + IP_WINDOW_MS });
    return true;
  }
  entry.count += 1;
  if (ipAttempts.size > 10_000) {
    ipAttempts.forEach((value, key) => {
      if (value.resetAt <= now) ipAttempts.delete(key);
    });
  }
  return entry.count <= ATTEMPTS_PER_IP;
}

function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) ? normalized : null;
}

/**
 * Preserves only HRB's opaque supermarket activation path across password login.
 * The browser never supplies an arbitrary redirect target in the request body:
 * we derive it from a same-host Referer and allow one exact path + one bounded token.
 */
function activationReturnPath(req: Request): string | null {
  const referer = req.get("referer");
  const host = req.get("host");
  if (!referer || !host) return null;
  try {
    const parsed = new URL(referer);
    if (parsed.host !== host || parsed.pathname !== "/activation") return null;
    const token = parsed.searchParams.get("retailClosure")?.trim() ?? "";
    if (!/^[A-Za-z0-9_-]{32,256}$/.test(token)) return null;
    return `/activation?retailClosure=${encodeURIComponent(token)}`;
  } catch {
    return null;
  }
}

export function registerPasswordLoginRoutes(app: Express) {
  app.get("/api/auth/methods", async (_req: Request, res: Response) => {
    const database = await db.getDb();
    res.set("Cache-Control", "no-store");
    let passwordUsable = false;
    if (database) {
      try {
        const result = await database.execute(sql`SELECT 1 FROM user_password_credentials LIMIT 1`);
        passwordUsable = result.rows.length > 0;
      } catch {
        passwordUsable = false;
      }
    }
    res.json({
      password: passwordUsable,
      microsoft: await microsoftLoginConfigured(),
      emailOtp: { configured: isSmtpConfigured() },
      phoneOtp: { configured: await phoneReady() },
      whatsappOtp: { configured: await phoneReady("whatsapp") },
    });
  });

  app.post("/api/auth/login", async (req: Request, res: Response) => {
    if (!throttleByIp(req)) {
      res.status(429).json({ error: "TOO_MANY_ATTEMPTS", retryAfterMinutes: 10 });
      return;
    }

    const email = typeof req.body?.email === "string" ? req.body.email : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const outcome = await attemptPasswordLogin(email, password);

    switch (outcome.status) {
      case "unavailable":
        res.status(503).json({ error: "DATABASE_UNAVAILABLE" });
        return;
      case "locked":
        res.status(423).json({
          error: "ACCOUNT_LOCKED",
          lockedUntil: outcome.lockedUntil.toISOString(),
          lockoutMinutes: LOCKOUT_MINUTES,
          maxAttempts: MAX_FAILED_ATTEMPTS,
        });
        return;
      case "no_password_set":
      case "invalid_credentials":
        res.status(401).json({ error: "INVALID_CREDENTIALS" });
        return;
      case "ok": {
        if (isMadarOwnerAccount(outcome.userId)) {
          res.status(401).json({ error: "INVALID_CREDENTIALS" });
          return;
        }
        const sessionToken = await sdk.createSessionToken(outcome.openId, {
          name: email,
          primaryLogin: !outcome.mustChangePassword,
          expiresInMs: ONE_YEAR_MS,
        });
        res.cookie(COOKIE_NAME, sessionToken, {
          ...getSessionCookieOptions(req),
          maxAge: ONE_YEAR_MS,
        });
        const identity = { id: outcome.userId, role: outcome.role };
        const platformOwner = isPlatformOwnerIdentity(identity);
        const activationReturn = activationReturnPath(req);
        res.json({
          ok: true,
          role: outcome.role,
          platformOwner,
          mustChangePassword: outcome.mustChangePassword,
          redirectTo: activationReturn ?? postLoginPathForIdentity(identity),
        });
        return;
      }
    }
  });

  app.post("/api/auth/reset-password", async (req: Request, res: Response) => {
    if (!throttleByIp(req)) {
      res.status(429).json({ error: "TOO_MANY_ATTEMPTS", retryAfterMinutes: 10 });
      return;
    }

    const email = normalizeEmail(req.body?.email);
    const code = typeof req.body?.code === "string" ? req.body.code.trim() : "";
    const newPassword = typeof req.body?.newPassword === "string" ? req.body.newPassword : "";

    if (!email || !/^\d{6}$/.test(code)) {
      res.status(400).json({ error: "INVALID_RESET_REQUEST" });
      return;
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      res.status(400).json({ error: "PASSWORD_TOO_SHORT", minLength: MIN_PASSWORD_LENGTH });
      return;
    }

    const verification = await verifyOtp(email, code, "password_reset", req.ip);
    if (!verification.valid) {
      res.status(401).json({ error: "INVALID_OR_EXPIRED_CODE", message: verification.message });
      return;
    }

    const database = await db.getDb();
    if (!database) {
      res.status(503).json({ error: "DATABASE_UNAVAILABLE" });
      return;
    }

    const result = await database.execute(sql`
      SELECT id, openid, role
      FROM users
      WHERE email IS NOT NULL
        AND lower(email) = ${email}
        AND status = 'active'
      LIMIT 2
    `);
    if (result.rows.length !== 1) {
      res.status(401).json({ error: "RESET_NOT_ALLOWED" });
      return;
    }

    const user = result.rows[0] as { id: number; openid: string; role: string };
    if (isMadarOwnerAccount(user.id)) {
      res.status(401).json({ error: "RESET_NOT_ALLOWED" });
      return;
    }
    await setPassword(user.id, newPassword);

    const sessionToken = await sdk.createSessionToken(user.openid, {
      name: email,
      expiresInMs: ONE_YEAR_MS,
    });
    res.cookie(COOKIE_NAME, sessionToken, {
      ...getSessionCookieOptions(req),
      maxAge: ONE_YEAR_MS,
    });

    const identity = { id: user.id, role: user.role };
    const platformOwner = isPlatformOwnerIdentity(identity);
    const activationReturn = activationReturnPath(req);
    res.json({
      ok: true,
      platformOwner,
      role: user.role,
      redirectTo: activationReturn ?? postLoginPathForIdentity(identity),
    });
  });
}
