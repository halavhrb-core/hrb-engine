import { parse as parseCookieHeader, serialize as serializeCookie } from "cookie";
import type { CookieOptions, NextFunction, Request, Response } from "express";
import { ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME } from "../../shared/const.ts";

export const ONBOARDING_SESSION_COOKIE_NAME = "hrb_onboarding_session";
export const ONBOARDING_REFRESH_COOKIE_NAME = "hrb_onboarding_refresh_token";
export const ONBOARDING_SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000;

export function isolateOnboardingCookieHeader(
  cookieHeader: string | undefined,
  platformCookieName: string,
): string | undefined {
  const cookies = parseCookieHeader(cookieHeader ?? "");
  const onboardingSession = cookies[ONBOARDING_SESSION_COOKIE_NAME];
  const onboardingRefresh = cookies[ONBOARDING_REFRESH_COOKIE_NAME];
  delete cookies[platformCookieName];
  delete cookies[ACCESS_COOKIE_NAME];
  delete cookies[REFRESH_COOKIE_NAME];
  delete cookies[ONBOARDING_SESSION_COOKIE_NAME];
  delete cookies[ONBOARDING_REFRESH_COOKIE_NAME];
  // During the migration window an onboarding cookie may be either the legacy
  // signed SDK token or the server-backed access token. Populate both verifier
  // slots; each verifier still performs its own cryptographic validation.
  if (onboardingSession) {
    cookies[platformCookieName] = onboardingSession;
    cookies[ACCESS_COOKIE_NAME] = onboardingSession;
  }
  if (onboardingRefresh) cookies[REFRESH_COOKIE_NAME] = onboardingRefresh;
  const isolated = Object.entries(cookies)
    .flatMap(([name, value]) => typeof value === "string" ? [serializeCookie(name, value)] : [])
    .join("; ");
  return isolated || undefined;
}

export function onboardingResponseCookieName(name: string, platformCookieName: string): string {
  if (name === platformCookieName) return ONBOARDING_SESSION_COOKIE_NAME;
  if (name === ACCESS_COOKIE_NAME) return ONBOARDING_SESSION_COOKIE_NAME;
  if (name === REFRESH_COOKIE_NAME) return ONBOARDING_REFRESH_COOKIE_NAME;
  return name;
}

export function onboardingResponseCookieOptions(
  name: string,
  platformCookieName: string,
  options: CookieOptions | undefined,
): CookieOptions | undefined {
  if (name !== platformCookieName && name !== ACCESS_COOKIE_NAME && name !== REFRESH_COOKIE_NAME) return options;
  const requested = typeof options?.maxAge === "number" ? options.maxAge : ONBOARDING_SESSION_MAX_AGE_MS;
  return { ...options, maxAge: Math.min(requested, ONBOARDING_SESSION_MAX_AGE_MS) };
}

/**
 * Reuses the canonical authentication implementation while isolating both the
 * preview access and refresh credentials. OAuth state cookies are preserved,
 * but platform sessions, platform refresh tokens and bearer tokens cannot
 * enter the onboarding surface.
 */
export function onboardingSessionBoundary(platformCookieName: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    delete req.headers.authorization;
    req.headers.cookie = isolateOnboardingCookieHeader(req.headers.cookie, platformCookieName);

    const onboardingSession = req.cookies?.[ONBOARDING_SESSION_COOKIE_NAME];
    const onboardingRefresh = req.cookies?.[ONBOARDING_REFRESH_COOKIE_NAME];
    if (req.cookies) {
      delete req.cookies[platformCookieName];
      delete req.cookies[ACCESS_COOKIE_NAME];
      delete req.cookies[REFRESH_COOKIE_NAME];
      delete req.cookies[ONBOARDING_SESSION_COOKIE_NAME];
      delete req.cookies[ONBOARDING_REFRESH_COOKIE_NAME];
      if (typeof onboardingSession === "string" && onboardingSession) {
        req.cookies[platformCookieName] = onboardingSession;
        req.cookies[ACCESS_COOKIE_NAME] = onboardingSession;
      }
      if (typeof onboardingRefresh === "string" && onboardingRefresh) {
        req.cookies[REFRESH_COOKIE_NAME] = onboardingRefresh;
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
