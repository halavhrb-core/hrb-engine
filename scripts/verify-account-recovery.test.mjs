import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const loginPath = new URL("../client/src/pages/Login.tsx", import.meta.url);
const authEntryPath = new URL("../client/src/lib/authEntry.ts", import.meta.url);
const resetRoutePath = new URL("../server/_core/passwordLoginRoutes.ts", import.meta.url);
const authRouterPath = new URL("../server/auth/router.ts", import.meta.url);

const [login, authEntry, resetRoute, authRouter] = await Promise.all([
  readFile(loginPath, "utf8"),
  readFile(authEntryPath, "utf8"),
  readFile(resetRoutePath, "utf8"),
  readFile(authRouterPath, "utf8"),
]);

test("the browser completes request, verify, reset, and authenticated redirect", () => {
  assert.match(login, /fetch\('\/api\/auth\/forgot-password'/);
  assert.match(login, /fetch\('\/api\/auth\/reset-password'/);
  assert.match(login, /resetStartSchema\.safeParse/);
  assert.match(login, /resetVerifySchema\.safeParse/);
  assert.match(login, /credentials: 'same-origin'/);
  assert.match(login, /safeEntryRedirect\(data\.redirectTo, window\.location\.origin\)/);
  assert.match(login, /onLogin\(platformOwner \? 'platform_owner'/);
});

test("the recovery UI keeps reset codes private and uses account-neutral response copy", () => {
  assert.doesNotMatch(login, /devCode|Reset OTP|console\.log/);
  assert.match(login, /إذا كان الحساب فعالًا فسيصل رمز التحقق/);
  assert.match(authRouter, /status\(202\)/);
  assert.match(authRouter, /إذا كان الحساب فعالاً فسيصلك رمز التحقق/);
  assert.match(authRouter, /if \(rows\.length === 1\)[\s\S]*requestOtp\(email, "password_reset"/);
});

test("client validation matches the server reset contract", () => {
  assert.match(authEntry, /regex\(\/\^\\d\{6\}\$\//);
  assert.match(authEntry, /newPassword: z\.string\(\)\.min\(12/);
  assert.match(authEntry, /value\.newPassword === value\.confirmPassword/);
  assert.match(login, /replace\(\/\\D\/g, ''\)\.slice\(0, 6\)/);
});

test("the server binds reset to the password-reset purpose and issues the canonical session", () => {
  assert.match(resetRoute, /verifyOtp\(email, code, "password_reset", req\.ip\)/);
  assert.match(resetRoute, /AND status = 'active'[\s\S]*LIMIT 2/);
  assert.match(resetRoute, /result\.rows\.length !== 1/);
  assert.match(resetRoute, /await setPassword\(user\.id, newPassword\)/);
  assert.match(resetRoute, /res\.cookie\(COOKIE_NAME, sessionToken/);
  assert.match(resetRoute, /redirectTo: activationReturn \?\? postLoginPathForIdentity\(identity\)/);
});
