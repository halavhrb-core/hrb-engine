import assert from "node:assert/strict";
import test from "node:test";
import { COOKIE_NAME, OAUTH_STATE_COOKIE, REFRESH_COOKIE_NAME } from "../shared/const.ts";
import {
  isolateOnboardingCookieHeader,
  onboardingResponseCookieName,
  onboardingResponseCookieOptions,
  ONBOARDING_REFRESH_COOKIE_NAME,
  ONBOARDING_SESSION_COOKIE_NAME,
  ONBOARDING_SESSION_MAX_AGE_MS,
} from "../server/onboarding/sessionBoundary.ts";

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
