import assert from "node:assert/strict";
import test from "node:test";
import { COOKIE_NAME, OAUTH_STATE_COOKIE } from "../shared/const.ts";
import {
  isolateOnboardingCookieHeader,
  onboardingResponseCookieName,
  onboardingResponseCookieOptions,
  ONBOARDING_SESSION_COOKIE_NAME,
  ONBOARDING_SESSION_MAX_AGE_MS,
} from "../server/onboarding/sessionBoundary.ts";

test("uses a session cookie name distinct from the platform", () => {
  assert.notEqual(ONBOARDING_SESSION_COOKIE_NAME, COOKIE_NAME);
});

test("drops a platform session while preserving non-session OAuth state", () => {
  const header = isolateOnboardingCookieHeader(
    `${COOKIE_NAME}=production-token; ${OAUTH_STATE_COOKIE}=oauth-state`,
    COOKIE_NAME,
  );
  assert.doesNotMatch(header ?? "", /production-token/);
  assert.match(header ?? "", new RegExp(OAUTH_STATE_COOKIE));
  assert.match(header ?? "", /oauth-state/);
});

test("maps only the onboarding session into the canonical verifier slot", () => {
  const header = isolateOnboardingCookieHeader(
    `${ONBOARDING_SESSION_COOKIE_NAME}=preview-token; preference=ar`,
    COOKIE_NAME,
  );
  assert.match(header ?? "", new RegExp(`${COOKIE_NAME}=preview-token`));
  assert.doesNotMatch(header ?? "", new RegExp(ONBOARDING_SESSION_COOKIE_NAME));
  assert.match(header ?? "", /preference=ar/);
});

test("prefers the isolated onboarding session when both cookie names arrive", () => {
  const header = isolateOnboardingCookieHeader(
    `${COOKIE_NAME}=production-token; ${ONBOARDING_SESSION_COOKIE_NAME}=preview-token`,
    COOKIE_NAME,
  );
  assert.match(header ?? "", new RegExp(`${COOKIE_NAME}=preview-token`));
  assert.doesNotMatch(header ?? "", /production-token/);
});

test("renames only session writes and clears, not OAuth or preference cookies", () => {
  assert.equal(onboardingResponseCookieName(COOKIE_NAME, COOKIE_NAME), ONBOARDING_SESSION_COOKIE_NAME);
  assert.equal(onboardingResponseCookieName(OAUTH_STATE_COOKIE, COOKIE_NAME), OAUTH_STATE_COOKIE);
  assert.equal(onboardingResponseCookieName("preference", COOKIE_NAME), "preference");
});

test("caps the isolated browser session lifetime at eight hours", () => {
  const options = onboardingResponseCookieOptions(
    COOKIE_NAME,
    COOKIE_NAME,
    { httpOnly: true, maxAge: 365 * 24 * 60 * 60 * 1000 },
  );
  assert.equal(options?.maxAge, ONBOARDING_SESSION_MAX_AGE_MS);
  assert.equal(options?.httpOnly, true);
});

test("does not alter non-session cookie options", () => {
  const options = { secure: true, sameSite: "lax" };
  assert.deepEqual(
    onboardingResponseCookieOptions(OAUTH_STATE_COOKIE, COOKIE_NAME, options),
    options,
  );
});
