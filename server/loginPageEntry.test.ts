import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The owner photographed a login page offering no way to sign in: no email
 * field, no password field, not even a Microsoft button — only "re-check". The
 * cause was that the page consulted msOAuth.getLoginUrl alone, so when the
 * Entra client secret was rejected there was nothing left to render.
 *
 * The password backend existed at that moment. It had simply never been wired
 * into the page, which is why every server-side test passed while the platform
 * was unusable. These assertions bind the two together so the backend cannot
 * drift away from the UI again.
 */
const page = readFileSync(resolve(process.cwd(), "client/src/pages/LoginPage.tsx"), "utf8");
const routes = readFileSync(resolve(process.cwd(), "server/_core/passwordLoginRoutes.ts"), "utf8");
const otpRoutes = readFileSync(resolve(process.cwd(), "server/auth/router.ts"), "utf8");

describe("login page always offers a way in", () => {
  it("renders an email and a password field", () => {
    expect(page).toContain('type="email"');
    expect(page).toContain('type="password"');
    expect(page).toContain("<form");
  });

  it("posts to the endpoint the server actually serves", () => {
    expect(page).toContain('"/api/auth/login"');
    expect(routes).toContain('"/api/auth/login"');
    expect(page).toContain('method: "POST"');
  });

  it("connects subscriber OTP login to both server endpoints", () => {
    expect(page).toContain('"/api/auth/request-otp"');
    expect(page).toContain('"/api/auth/verify-otp"');
    expect(otpRoutes).toContain('authRouter.post("/request-otp", requestLoginOtp)');
  });

  it("asks the server which methods are usable instead of assuming", () => {
    expect(page).toContain('"/api/auth/methods"');
    expect(routes).toContain('"/api/auth/methods"');
  });

  it("still offers Microsoft as a first-class path", () => {
    expect(page).toContain("msOAuth.getLoginUrl");
    expect(page).toContain("الدخول عبر حساب Microsoft");
  });

  it("does not auto-redirect away when the password path is available", () => {
    // A bare `window.location.replace(url)` on readiness would deny the owner
    // any chance to pick the recovery path.
    expect(page).toContain("autoRedirect");
    expect(page).toMatch(/autoRedirect\s*=\s*microsoftReady\s*&&\s*!passwordAvailable/);
  });

  it("keeps the form reachable when the methods probe fails", () => {
    // Hiding the form on a probe error would reproduce the lockout: the probe is
    // the least reliable part of the page, and the form is the last way in.
    expect(page).toContain("setMethods({ password: true, microsoft: true })");
    expect(page).toContain("methods?.password !== false");
  });

  it("handles lockout and throttling distinctly from bad credentials", () => {
    for (const code of ["ACCOUNT_LOCKED", "TOO_MANY_ATTEMPTS", "DATABASE_UNAVAILABLE"]) {
      expect(page).toContain(code);
      expect(routes).toContain(code);
    }
  });

  it("gives one identical message for wrong password and unknown account", () => {
    // Two distinguishable messages would confirm which addresses have accounts.
    expect(page).toContain("البريد الإلكتروني أو كلمة المرور غير صحيحة");
    expect(page).not.toContain("لا يوجد حساب");
    expect(page).not.toContain("الحساب غير موجود");
  });

  it("uses credential autocomplete attributes so password managers work", () => {
    expect(page).toContain('autoComplete="username"');
    expect(page).toContain('autoComplete="current-password"');
  });

  it("labels both inputs for assistive technology", () => {
    expect(page).toContain('htmlFor="hrb-email"');
    expect(page).toContain('htmlFor="hrb-password"');
    expect(page).toContain('id="hrb-email"');
    expect(page).toContain('id="hrb-password"');
  });

  it("announces errors to screen readers", () => {
    expect(page).toContain('role="alert"');
    expect(page).toContain('aria-live="polite"');
  });

  it("reloads rather than soft-navigating after sign-in", () => {
    // A client-side route change would reuse the anonymous tRPC cache and land
    // the owner on an empty dashboard despite a valid session cookie.
    expect(page).toContain("window.location.assign");
  });

  it("binds the password only to the controlled input, never to visible text", () => {
    // `value={password}` on the input is the correct binding; what must not
    // exist is the value appearing as rendered content or in a URL.
    expect(page).toContain("value={password}");
    expect(page).not.toMatch(/>\s*\{password\}\s*</);
    expect(page).not.toMatch(/password=\$\{password\}/);
    expect(page).not.toMatch(/console\.(log|info|warn)\([^)]*password/);
  });
});
