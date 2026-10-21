import { parse as parseCookieHeader, serialize as serializeCookie } from "cookie";
import type { CookieOptions, NextFunction, Request, Response } from "express";

export const ONBOARDING_SESSION_COOKIE_NAME = "hrb_onboarding_session";
export const ONBOARDING_SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000;

export function isolateOnboardingCookieHeader(
  cookieHeader: string | undefined,
  platformCookieName: string,
): string | undefined {
  const cookies = parseCookieHeader(cookieHeader ?? "");
  const onboardingSession = cookies[ONBOARDING_SESSION_COOKIE_NAME];
  delete cookies[platformCookieName];
  delete cookies[ONBOARDING_SESSION_COOKIE_NAME];
  if (onboardingSession) cookies[platformCookieName] = onboardingSession;
  const isolated = Object.entries(cookies)
    .flatMap(([name, value]) => typeof value === "string" ? [serializeCookie(name, value)] : [])
    .join("; ");
  return isolated || undefined;
}

export function onboardingResponseCookieName(name: string, platformCookieName: string): string {
  return name === platformCookieName ? ONBOARDING_SESSION_COOKIE_NAME : name;
}

export function onboardingResponseCookieOptions(
  name: string,
  platformCookieName: string,
  options: CookieOptions | undefined,
): CookieOptions | undefined {
  if (name !== platformCookieName) return options;
  const requested = typeof options?.maxAge === "number" ? options.maxAge : ONBOARDING_SESSION_MAX_AGE_MS;
  return { ...options, maxAge: Math.min(requested, ONBOARDING_SESSION_MAX_AGE_MS) };
}

/**
 * Reuses the canonical authentication implementation while isolating the
 * preview's browser-session namespace. OAuth state cookies are preserved, but
 * platform sessions and bearer tokens cannot enter the onboarding surface.
 */
export function onboardingSessionBoundary(platformCookieName: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    delete req.headers.authorization;
    req.headers.cookie = isolateOnboardingCookieHeader(req.headers.cookie, platformCookieName);

    const onboardingSession = req.cookies?.[ONBOARDING_SESSION_COOKIE_NAME];
    if (req.cookies) {
      delete req.cookies[platformCookieName];
      delete req.cookies[ONBOARDING_SESSION_COOKIE_NAME];
      if (typeof onboardingSession === "string" && onboardingSession) {
        req.cookies[platformCookieName] = onboardingSession;
      }
    }

    const setCookie = res.cookie.bind(res);
    res.cookie = ((name: string, value: unknown, options?: CookieOptions) =>
      setCookie(
        onboardingResponseCookieName(name, platformCookieName),
        value,
        onboardingResponseCookieOptions(name, platformCookieName, options),
      )) as typeof res.cookie;

    const clearCookie = res.clearCookie.bind(res);
    res.clearCookie = ((name: string, options?: CookieOptions) =>
      clearCookie(onboardingResponseCookieName(name, platformCookieName), options)) as typeof res.clearCookie;

    next();
  };
}
