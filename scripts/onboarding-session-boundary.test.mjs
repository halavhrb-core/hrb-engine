import assert from "node:assert/strict";
import test from "node:test";
import { ACCESS_COOKIE_NAME, COOKIE_NAME, OAUTH_STATE_COOKIE, REFRESH_COOKIE_NAME } from "../shared/const.ts";
import {
  isolateOnboardingCookieHeader,
  onboardingSessionBoundary,
  onboardingResponseCookieName,
  onboardingResponseCookieOptions,
  ONBOARDING_REFRESH_COOKIE_NAME,
  ONBOARDING_SESSION_COOKIE_NAME,
  ONBOARDING_SESSION_MAX_AGE_MS,
} from "../server/onboarding/sessionBoundary.ts";
import { SESSION_COOKIE_CLEAR_PLAN } from "../server/auth/sessionTerminationPolicy.ts";

test("uses access and refresh cookie names distinct from the platform", () => {
  assert.notEqual(ONBOARDING_SESSION_COOKIE_NAME, COOKIE_NAME);
  assert.notEqual(ONBOARDING_REFRESH_COOKIE_NAME, REFRESH_COOKIE_NAME);
});

test("drops platform access and refresh credentials while preserving OAuth state", () => {
  const header = isolateOnboardingCookieHeader(
    `${COOKIE_NAME}=production-token; ${REFRESH_COOKIE_NAME}=production-refresh; ${OAUTH_STATE_COOKIE}=oauth-state`,
    COOKIE_NAME,
  );
  assert.doesNotMatch(header ?? "", /production-token|production-refresh/);
  assert.match(header ?? "", new RegExp(OAUTH_STATE_COOKIE));
  assert.match(header ?? "", /oauth-state/);
});

test("maps only onboarding access and refresh credentials into canonical verifier slots", () => {
  const header = isolateOnboardingCookieHeader(
    `${ONBOARDING_SESSION_COOKIE_NAME}=preview-token; ${ONBOARDING_REFRESH_COOKIE_NAME}=preview-refresh; preference=ar`,
    COOKIE_NAME,
  );
  assert.match(header ?? "", new RegExp(`${COOKIE_NAME}=preview-token`));
  assert.match(header ?? "", new RegExp(`${ACCESS_COOKIE_NAME}=preview-token`));
  assert.match(header ?? "", new RegExp(`${REFRESH_COOKIE_NAME}=preview-refresh`));
  assert.doesNotMatch(header ?? "", new RegExp(`${ONBOARDING_SESSION_COOKIE_NAME}=`));
  assert.doesNotMatch(header ?? "", new RegExp(`${ONBOARDING_REFRESH_COOKIE_NAME}=`));
  assert.match(header ?? "", /preference=ar/);
});

test("prefers isolated onboarding credentials when both namespaces arrive", () => {
  const header = isolateOnboardingCookieHeader(
    `${COOKIE_NAME}=production-token; ${REFRESH_COOKIE_NAME}=production-refresh; ${ONBOARDING_SESSION_COOKIE_NAME}=preview-token; ${ONBOARDING_REFRESH_COOKIE_NAME}=preview-refresh`,
    COOKIE_NAME,
  );
  assert.match(header ?? "", new RegExp(`${COOKIE_NAME}=preview-token`));
  assert.match(header ?? "", new RegExp(`${REFRESH_COOKIE_NAME}=preview-refresh`));
  assert.doesNotMatch(header ?? "", /production-token|production-refresh/);
});

test("renames both session credential writes and clears, not OAuth or preference cookies", () => {
  assert.equal(onboardingResponseCookieName(COOKIE_NAME, COOKIE_NAME), ONBOARDING_SESSION_COOKIE_NAME);
  assert.equal(onboardingResponseCookieName(ACCESS_COOKIE_NAME, COOKIE_NAME), ONBOARDING_SESSION_COOKIE_NAME);
  assert.equal(onboardingResponseCookieName(REFRESH_COOKIE_NAME, COOKIE_NAME), ONBOARDING_REFRESH_COOKIE_NAME);
  assert.equal(onboardingResponseCookieName(OAUTH_STATE_COOKIE, COOKIE_NAME), OAUTH_STATE_COOKIE);
  assert.equal(onboardingResponseCookieName("preference", COOKIE_NAME), "preference");
});

test("caps both isolated browser credentials at eight hours", () => {
  for (const name of [COOKIE_NAME, REFRESH_COOKIE_NAME]) {
    const options = onboardingResponseCookieOptions(
      name,
      COOKIE_NAME,
      { httpOnly: true, maxAge: 365 * 24 * 60 * 60 * 1000 },
    );
    assert.equal(options?.maxAge, ONBOARDING_SESSION_MAX_AGE_MS);
    assert.equal(options?.httpOnly, true);
  }
});

test("does not alter non-session cookie options", () => {
  const options = { secure: true, sameSite: "lax" };
  assert.deepEqual(
    onboardingResponseCookieOptions(OAUTH_STATE_COOKIE, COOKIE_NAME, options),
    options,
  );
});

test("middleware removes platform bearer and maps only isolated request credentials", () => {
  const req = {
    headers: {
      authorization: "Bearer production-access",
      cookie: `${COOKIE_NAME}=production-token; ${REFRESH_COOKIE_NAME}=production-refresh; ${ONBOARDING_SESSION_COOKIE_NAME}=preview-token; ${ONBOARDING_REFRESH_COOKIE_NAME}=preview-refresh; preference=ar`,
    },
    cookies: {
      [COOKIE_NAME]: "production-token",
      [REFRESH_COOKIE_NAME]: "production-refresh",
      [ONBOARDING_SESSION_COOKIE_NAME]: "preview-token",
      [ONBOARDING_REFRESH_COOKIE_NAME]: "preview-refresh",
      preference: "ar",
    },
  };
  const res = {
    cookie() { return this; },
    clearCookie() { return this; },
  };
  let nextCalls = 0;

  onboardingSessionBoundary(COOKIE_NAME)(req, res, () => { nextCalls += 1; });

  assert.equal(nextCalls, 1);
  assert.equal(req.headers.authorization, undefined);
  assert.match(req.headers.cookie, new RegExp(`${COOKIE_NAME}=preview-token`));
  assert.match(req.headers.cookie, new RegExp(`${REFRESH_COOKIE_NAME}=preview-refresh`));
  assert.doesNotMatch(req.headers.cookie, /production-token|production-refresh/);
  assert.deepEqual(req.cookies, {
    [COOKIE_NAME]: "preview-token",
    [ACCESS_COOKIE_NAME]: "preview-token",
    [REFRESH_COOKIE_NAME]: "preview-refresh",
    preference: "ar",
  });
});

test("middleware renames and caps canonical credential writes and clears", () => {
  const writes = [];
  const clears = [];
  const req = { headers: {}, cookies: {} };
  const res = {
    cookie(name, value, options) { writes.push({ name, value, options }); return this; },
    clearCookie(name, options) { clears.push({ name, options }); return this; },
  };
  onboardingSessionBoundary(COOKIE_NAME)(req, res, () => undefined);

  res.cookie(COOKIE_NAME, "access", { httpOnly: true, maxAge: 365 * 24 * 60 * 60 * 1000 });
  res.cookie(ACCESS_COOKIE_NAME, "server-access", { httpOnly: true, maxAge: 30 * 60 * 1000 });
  res.cookie(REFRESH_COOKIE_NAME, "refresh", { httpOnly: true, maxAge: 7 * 24 * 60 * 60 * 1000 });
  res.cookie("preference", "ar", { secure: true });
  res.clearCookie(COOKIE_NAME, { path: "/" });
  res.clearCookie(REFRESH_COOKIE_NAME, { path: "/api/auth" });

  assert.deepEqual(writes, [
    { name: ONBOARDING_SESSION_COOKIE_NAME, value: "access", options: { httpOnly: true, maxAge: ONBOARDING_SESSION_MAX_AGE_MS } },
    { name: ONBOARDING_SESSION_COOKIE_NAME, value: "server-access", options: { httpOnly: true, maxAge: 30 * 60 * 1000 } },
    { name: ONBOARDING_REFRESH_COOKIE_NAME, value: "refresh", options: { httpOnly: true, maxAge: ONBOARDING_SESSION_MAX_AGE_MS } },
    { name: "preference", value: "ar", options: { secure: true } },
  ]);
  assert.deepEqual(clears, [
    { name: ONBOARDING_SESSION_COOKIE_NAME, options: { path: "/" } },
    { name: ONBOARDING_REFRESH_COOKIE_NAME, options: { path: "/api/auth" } },
  ]);
});

test("maps the complete termination plan into isolated onboarding cookies", () => {
  const clears = [];
  const req = { headers: {}, cookies: {} };
  const res = {
    cookie() { return this; },
    clearCookie(name, options) { clears.push({ name, options }); return this; },
  };
  onboardingSessionBoundary(COOKIE_NAME)(req, res, () => undefined);

  for (const cookie of SESSION_COOKIE_CLEAR_PLAN) {
    res.clearCookie(cookie.name, { path: cookie.path });
  }

  assert.deepEqual(clears, [
    { name: ONBOARDING_SESSION_COOKIE_NAME, options: { path: "/" } },
    { name: ONBOARDING_REFRESH_COOKIE_NAME, options: { path: "/api/auth" } },
    { name: ONBOARDING_SESSION_COOKIE_NAME, options: { path: "/" } },
  ]);
});
