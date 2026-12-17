import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const appPath = new URL("../client/src/App.tsx", import.meta.url);
const loginPagePath = new URL("../client/src/pages/LoginPage.tsx", import.meta.url);
const authEntryPath = new URL("../client/src/lib/authEntry.ts", import.meta.url);
const resetRoutePath = new URL("../server/_core/passwordLoginRoutes.ts", import.meta.url);
const authRouterPath = new URL("../server/auth/router.ts", import.meta.url);
const otpPath = new URL("../server/auth/otp.ts", import.meta.url);
const sdkPath = new URL("../server/_core/sdk.ts", import.meta.url);
const credentialPath = new URL("../server/_core/passwordCredential.ts", import.meta.url);

const [app, loginPage, authEntry, resetRoute, authRouter, otp, sdk, credential] = await Promise.all([
  readFile(appPath, "utf8"),
  readFile(loginPagePath, "utf8"),
  readFile(authEntryPath, "utf8"),
  readFile(resetRoutePath, "utf8"),
  readFile(authRouterPath, "utf8"),
  readFile(otpPath, "utf8"),
  readFile(sdkPath, "utf8"),
  readFile(credentialPath, "utf8"),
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
  assert.match(route, /waitForNeutralForgotPasswordResponse\(startedAt\)/);
  assert.match(route, /void requestOtp\([\s\S]*\.catch\(/);
  assert.doesNotMatch(route, /await requestOtp\(email, "password_reset"/);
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
  assert.match(resetRoute, /await revokeAllUserSessions\(user\.id, req\.ip\)/);
  assert.match(resetRoute, /res\.cookie\(COOKIE_NAME, sessionToken/);
  assert.match(resetRoute, /redirectTo: activationReturn \?\? postLoginPathForIdentity\(identity\)/);
});


test("OTP verification locks and consumes the newest matching code in the same transaction", () => {
  const verification = otp.slice(otp.indexOf("export async function verifyOtp("), otp.indexOf("async function sendOtpEmail("));
  const transaction = verification.match(/await db\.transaction\(async \(tx\)([\s\S]*?)\n  \}\);/)?.[1];
  assert.ok(transaction);
  const body = transaction.replace(/\s+/g, " ");
  let cursor = 0;
  for (const step of [
    "await tx .select() .from(otpCodes)",
    "eq(otpCodes.email, email)",
    "eq(otpCodes.purpose, purpose)",
    "eq(otpCodes.used, false)",
    "gt(otpCodes.expiresAt, new Date())",
    '.orderBy(desc(otpCodes.createdAt)) .limit(1) .for("update")',
    "otpRecord.expiresAt.getTime() <= Date.now()",
    "otpRecord.attempts >= otpRecord.maxAttempts",
    "const attempts = otpRecord.attempts + 1",
    "expectedHash.length === providedHash.length && crypto.timingSafeEqual(expectedHash, providedHash)",
    "const consumed = valid || attempts >= otpRecord.maxAttempts",
    "await tx.update(otpCodes).set({ attempts, used: consumed, usedAt: consumed ? new Date() : null, }).where(eq(otpCodes.id, otpRecord.id))",
    "if (!valid && consumed)",
    'action: "otp_max_attempts"',
    'auditStatus: "blocked"',
  ]) {
    const index = body.indexOf(step, cursor);
    assert.notEqual(index, -1, "Missing or out of order in the locked transaction: " + step);
    cursor = index + step.length;
  }
  assert.doesNotMatch(transaction, /\bdb\.(select|update|execute)\b/);
});

test("undelivered OTPs are timestamped and invalidated only for the intended address, purpose and hash", () => {
  const failed = otp.slice(otp.indexOf("if (!sent)"), otp.indexOf("export async function verifyOtp("));
  assert.match(failed, /await db\.update\(otpCodes\)\.set\(\{ used: true, usedAt: new Date\(\) \}\)\.where\(and\(/);
  assert.match(failed, /eq\(otpCodes\.email, email\), eq\(otpCodes\.purpose, purpose\),/);
  assert.match(failed, /eq\(otpCodes\.codeHash, codeHash\), eq\(otpCodes\.used, false\),/);
  assert.doesNotMatch(otp, /\.set\(\{\s*used: true\s*\}\)/);
});

test("canonical cookies are invalidated by password rotation", () => {
  assert.match(sdk, /\.setIssuedAt\(\)/);
  assert.match(sdk, /isCanonicalSessionCurrent\(user\.id, session\.issuedAt\)/);
  assert.match(credential, /SELECT password_changed_at[\s\S]*FROM user_password_credentials/);
  assert.match(credential, /Math\.floor\(changedAt \/ 1000\) <= issuedAtSeconds/);
});
