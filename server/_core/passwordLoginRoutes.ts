import type { Express, Request, Response } from "express";
import { sql } from "drizzle-orm";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import { getSessionCookieOptions } from "./cookies";
import { sdk } from "./sdk";
import { attemptPasswordLogin, LOCKOUT_MINUTES, MAX_FAILED_ATTEMPTS } from "./passwordCredential";
import * as db from "../db";

/**
 * Password sign-in, mounted alongside the Microsoft route.
 *
 * The live sign-in screen currently offers a single "retry" button because
 * Microsoft is the only configured provider, so a rejected Entra secret leaves
 * the owner with no way into the platform. This route restores an access path
 * the repository controls, and is deliberately narrow: verify a credential,
 * mint the same session the Microsoft callback mints, set the same cookie.
 *
 * It shares the OAuth callback's session mechanics on purpose. A second,
 * parallel session format would mean two things to audit, two things to revoke,
 * and a real chance that one of them quietly stops honouring logout.
 */

// Per-IP throttle. The database enforces per-account lockout, but that alone
// still lets one source spray many accounts cheaply, since each account has its
// own budget. This bounds the source as well.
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
  // Bounded cleanup keeps this map from growing without limit under a spray.
  if (ipAttempts.size > 10_000) {
    ipAttempts.forEach((value, key) => {
      if (value.resetAt <= now) ipAttempts.delete(key);
    });
  }
  return entry.count <= ATTEMPTS_PER_IP;
}

export function registerPasswordLoginRoutes(app: Express) {
  /**
   * Tells the sign-in screen which methods actually work right now.
   *
   * Unauthenticated by necessity: a visitor who cannot sign in is precisely the
   * caller who needs this answer. It reveals only which methods are usable, not
   * why a provider is misconfigured, and never a secret or an account's
   * existence.
   */
  app.get("/api/auth/methods", async (_req: Request, res: Response) => {
    const database = await db.getDb();
    let passwordUsable = false;
    if (database) {
      try {
        // Password sign-in is only advertised once a credential exists. Offering
        // a form that cannot succeed for anyone is worse than not offering it,
        // and a missing table must read as "unavailable", never as a 500.
        const result = await database.execute(
          sql`SELECT 1 FROM user_password_credentials LIMIT 1`,
        );
        passwordUsable = result.rows.length > 0;
      } catch {
        passwordUsable = false;
      }
    }
    res.json({ password: passwordUsable, microsoft: true });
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
        // The account holder needs to know waiting resolves this, otherwise the
        // only sensible-looking action is to keep guessing.
        res.status(423).json({
          error: "ACCOUNT_LOCKED",
          lockedUntil: outcome.lockedUntil.toISOString(),
          lockoutMinutes: LOCKOUT_MINUTES,
          maxAttempts: MAX_FAILED_ATTEMPTS,
        });
        return;

      case "no_password_set":
      case "invalid_credentials":
        // Both answer identically. Distinguishing them would confirm that an
        // address has an account, which is the enumeration this path must not
        // provide. The per-account branch still absorbs equivalent work.
        res.status(401).json({ error: "INVALID_CREDENTIALS" });
        return;

      case "ok": {
        const sessionToken = await sdk.createSessionToken(outcome.openId, {
          name: email,
          expiresInMs: ONE_YEAR_MS,
        });
        res.cookie(COOKIE_NAME, sessionToken, {
          ...getSessionCookieOptions(req),
          maxAge: ONE_YEAR_MS,
        });
        res.json({
          ok: true,
          role: outcome.role,
          mustChangePassword: outcome.mustChangePassword,
          redirectTo: outcome.role === "admin" ? "/admin/platform" : "/dashboard",
        });
        return;
      }
    }
  });
}
