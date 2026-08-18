import { COOKIE_NAME } from "@shared/const";
import type { CookieOptions, Request, Response } from "express";

export const ACCESS_COOKIE_MAX_AGE_MS = 30 * 60 * 1000;
export const REFRESH_COOKIE_NAME = "hrb_refresh_token";
export const REFRESH_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function isSecureRequest(req: Request): boolean {
  const forwarded = req.headers["x-forwarded-proto"];
  const values = Array.isArray(forwarded) ? forwarded : forwarded?.split(",") || [];
  return req.protocol === "https" || values.some(value => value.trim().toLowerCase() === "https");
}

function commonOptions(req: Request): Pick<CookieOptions, "httpOnly" | "secure" | "sameSite"> {
  const secure = isSecureRequest(req);
  return {
    httpOnly: true,
    secure,
    sameSite: secure ? "none" : "lax",
  };
}

export function setSessionCookies(
  req: Request,
  res: Response,
  session: { accessToken: string; refreshToken: string },
): void {
  res.cookie(COOKIE_NAME, session.accessToken, {
    ...commonOptions(req),
    path: "/",
    maxAge: ACCESS_COOKIE_MAX_AGE_MS,
  });
  res.cookie(REFRESH_COOKIE_NAME, session.refreshToken, {
    ...commonOptions(req),
    path: "/api/auth",
    maxAge: REFRESH_COOKIE_MAX_AGE_MS,
  });
}

export function clearSessionCookies(req: Request, res: Response): void {
  res.clearCookie(COOKIE_NAME, { ...commonOptions(req), path: "/" });
  res.clearCookie(REFRESH_COOKIE_NAME, { ...commonOptions(req), path: "/api/auth" });
  // Compatibility cleanup for the retired preview/session cookie name.
  res.clearCookie("hrb_session", { ...commonOptions(req), path: "/" });
}
