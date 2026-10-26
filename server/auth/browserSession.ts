import type { Request, Response } from "express";
import { ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "../_core/cookies";
import { createSession, revokeSession } from "./sessions";
import {
  SESSION_COOKIE_CLEAR_PLAN,
  terminateSession,
  type SessionTerminationReceipt,
} from "./sessionTerminationPolicy";

export const ACCESS_COOKIE_MAX_AGE_MS = 30 * 60 * 1000;
export const REFRESH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

type BrowserSessionTokens = { accessToken: string; refreshToken: string };

function refreshCookieOptions(req: Request) {
  return { ...getSessionCookieOptions(req), path: "/api/auth" };
}

export function setBrowserSessionCookies(req: Request, res: Response, session: BrowserSessionTokens): void {
  res.cookie(ACCESS_COOKIE_NAME, session.accessToken, {
    ...getSessionCookieOptions(req),
    maxAge: ACCESS_COOKIE_MAX_AGE_MS,
  });
  res.cookie(REFRESH_COOKIE_NAME, session.refreshToken, {
    ...refreshCookieOptions(req),
    maxAge: REFRESH_COOKIE_MAX_AGE_MS,
  });
}

export async function issueBrowserSession(req: Request, res: Response, userId: number): Promise<BrowserSessionTokens> {
  const userAgent = req.headers["user-agent"];
  const session = await createSession(
    userId,
    req.ip || req.socket.remoteAddress || "",
    typeof userAgent === "string" ? userAgent : undefined,
  );
  setBrowserSessionCookies(req, res, session);
  return session;
}

function clearCookieOptions(req: Request, path: "/" | "/api/auth") {
  return path === "/api/auth"
    ? refreshCookieOptions(req)
    : getSessionCookieOptions(req);
}

export function clearBrowserSessionCookies(req: Request, res: Response): void {
  for (const cookie of SESSION_COOKIE_CLEAR_PLAN) {
    res.clearCookie(cookie.name, clearCookieOptions(req, cookie.path));
  }
}

export async function terminateBrowserSession(
  req: Request,
  res: Response,
): Promise<SessionTerminationReceipt> {
  return terminateSession({
    refreshToken: requestRefreshToken(req),
    revokeRefreshToken: revokeSession,
    clearCookie: cookie => {
      res.clearCookie(cookie.name, clearCookieOptions(req, cookie.path));
    },
  });
}

export function requestAccessToken(req: Request): string | null {
  const cookieToken = req.cookies?.[ACCESS_COOKIE_NAME];
  if (typeof cookieToken === "string" && cookieToken) return cookieToken;
  const authorization = req.headers.authorization;
  return typeof authorization === "string" && authorization.startsWith("Bearer ")
    ? authorization.slice(7).trim() || null : null;
}

export function requestRefreshToken(req: Request): string | null {
  const token = req.cookies?.[REFRESH_COOKIE_NAME];
  return typeof token === "string" && token ? token : null;
}
