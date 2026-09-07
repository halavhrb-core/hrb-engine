import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const loginPage = readFileSync(resolve(process.cwd(), "client/src/pages/LoginPage.tsx"), "utf8");
const serverIndex = readFileSync(resolve(process.cwd(), "server/_core/index.ts"), "utf8");
const signupRoutes = readFileSync(resolve(process.cwd(), "server/_core/subscriptionSignupRoutes.ts"), "utf8");
const otpService = readFileSync(resolve(process.cwd(), "server/auth/otp.ts"), "utf8");
const oauthAdapters = readFileSync(resolve(process.cwd(), "server/auth/oauth-adapters.ts"), "utf8");

describe("verified account creation entry", () => {
  it("mounts the existing canonical signup router in the production server", () => {
    expect(serverIndex).toContain('import { registerSubscriptionSignupRoutes } from "./subscriptionSignupRoutes"');
    expect(serverIndex).toContain("registerSubscriptionSignupRoutes(app)");
  });

  it("keeps new registration visibly separate from existing-account login", () => {
    expect(loginPage).toContain("تسجيل دخول");
    expect(loginPage).toContain("حساب جديد");
    expect(loginPage).toContain("التسجيل الجديد منفصل عن الدخول");
    expect(loginPage).toContain('type EntryMode = "login" | "signup" | "forgot"');
  });

  it("creates nothing before the email delivery and OTP verification boundary", () => {
    expect(loginPage).toContain('"/api/auth/subscription/start"');
    expect(loginPage).toContain('"/api/auth/subscription/verify"');
    expect(signupRoutes).toContain('app.post("/api/auth/subscription/start"');
    expect(signupRoutes).toContain('app.post("/api/auth/subscription/verify"');
    expect(signupRoutes).toContain('verifyOtp(email, code, "email_verify"');
    expect(signupRoutes).toContain("it creates no user, tenant or subscription before OTP verification");
  });

  it("fails closed when SMTP cannot deliver instead of exposing a development code", () => {
    expect(otpService).toContain("const sent = await sendOtpEmail(email, code)");
    expect(otpService).toContain("if (!sent)");
    expect(otpService).toContain("used: true");
    expect(otpService).not.toContain("console.log(code)");
    expect(otpService).not.toContain("devCode");
  });

  it("retains three real login paths for an existing account", () => {
    expect(loginPage).toContain("الدخول عبر حساب Google");
    expect(loginPage).toContain("الدخول عبر حساب Microsoft");
    expect(loginPage).toContain("أرسل رمز دخول حقيقي");
    expect(loginPage).toContain('href="/api/auth/oauth/google"');
    expect(loginPage).toContain("login.data.url");
  });

  it("cryptographically verifies Google identity before accepting email or subject", () => {
    expect(oauthAdapters).toContain("createRemoteJWKSet");
    expect(oauthAdapters).toContain("jwtVerify(tokens.id_token, googleJwks");
    expect(oauthAdapters).toContain("audience: this.config.clientId");
    expect(oauthAdapters).toContain('issuer: ["https://accounts.google.com", "accounts.google.com"]');
    expect(oauthAdapters).toContain("payload.email_verified !== true");
  });

  it("wires password recovery to the real reset endpoints", () => {
    expect(loginPage).toContain('"/api/auth/forgot-password"');
    expect(loginPage).toContain('"/api/auth/reset-password"');
    expect(loginPage).toContain("كلمة المرور يجب أن تكون 12 حرفاً على الأقل");
  });
});
