import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const appPath = new URL("../client/src/App.tsx", import.meta.url);
const loginPagePath = new URL("../client/src/pages/LoginPage.tsx", import.meta.url);
const authEntryPath = new URL("../client/src/lib/authEntry.ts", import.meta.url);
const resetRoutePath = new URL("../server/_core/passwordLoginRoutes.ts", import.meta.url);
const authRouterPath = new URL("../server/auth/router.ts", import.meta.url);

const [app, loginPage, authEntry, resetRoute, authRouter] = await Promise.all([
  readFile(appPath, "utf8"),
  readFile(loginPagePath, "utf8"),
  readFile(authEntryPath, "utf8"),
  readFile(resetRoutePath, "utf8"),
  readFile(authRouterPath, "utf8"),
]);

test("the public /login route mounts the covered LoginPage component", () => {
  assert.match(app, /import LoginPage from ["']\.\/pages\/LoginPage["']/);
  assert.match(app, /publicPath === ["']\/login["'][\s\S]*return <LoginPage\s*\/>/);
});

test("the mounted browser flow requests, verifies, resets, and follows a bounded redirect", () => {
  assert.match(loginPage, /function ForgotPassword\(/);
  assert.match(loginPage, /postJson\(["']\/api\/auth\/forgot-password["']/);
  assert.match(loginPage, /postJson\(["']\/api\/auth\/reset-password["']/);
  assert.match(loginPage, /resetStartSchema\.safeParse/);
  assert.match(loginPage, /resetVerifySchema\.safeParse/);
  assert.match(loginPage, /credentials: ["']same-origin["']/);
  assert.match(loginPage, /if \(inFlight\.current\) return/);
  assert.match(loginPage, /resolveMarketingReturnTarget\(redirectTo, requested, window\.location\.origin\)/);
  assert.doesNotMatch(loginPage, /devCode|Reset OTP|console\.log/);
});

test("the forgot-password route returns account-neutral status and copy", () => {
  const start = authRouter.indexOf('authRouter.post("/forgot-password"');
  const end = authRouter.indexOf('authRouter.get("/verify-cr"', start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const route = authRouter.slice(start, end);
  assert.match(route, /status\(202\)/);
  assert.match(route, /إذا كان الحساب فعالاً فسيصلك رمز التحقق/);
  assert.match(route, /if \(rows\.length === 1\)[\s\S]*requestOtp\(email, "password_reset"/);
});

test("client validation matches the server reset contract", () => {
  assert.match(authEntry, /regex\(\/\^\\d\{6\}\$\//);
  assert.match(authEntry, /newPassword: z\.string\(\)\.min\(12/);
  assert.match(authEntry, /value\.newPassword === value\.confirmPassword/);
  assert.match(loginPage, /replace\(\/\\D\/g, ""\)\.slice\(0, 6\)/);
});

test("the server binds reset to the password-reset purpose and issues the canonical session", () => {
  assert.match(resetRoute, /verifyOtp\(email, code, "password_reset", req\.ip\)/);
  assert.match(resetRoute, /AND status = 'active'[\s\S]*LIMIT 2/);
  assert.match(resetRoute, /result\.rows\.length !== 1/);
  assert.match(resetRoute, /await setPassword\(user\.id, newPassword\)/);
  assert.match(resetRoute, /res\.cookie\(COOKIE_NAME, sessionToken/);
  assert.match(resetRoute, /redirectTo: activationReturn \?\? postLoginPathForIdentity\(identity\)/);
});
