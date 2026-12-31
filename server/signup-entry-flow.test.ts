import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const loginPage = readFileSync(resolve(process.cwd(), "client/src/pages/LoginPage.tsx"), "utf8");
const authEntry = readFileSync(resolve(process.cwd(), "client/src/lib/authEntry.ts"), "utf8");
const serverIndex = readFileSync(resolve(process.cwd(), "server/_core/index.ts"), "utf8");
const signupRoutes = readFileSync(resolve(process.cwd(), "server/_core/subscriptionSignupRoutes.ts"), "utf8");
const provisioning = readFileSync(resolve(process.cwd(), "server/_core/subscriberProvisioning.ts"), "utf8");
const googleSignup = readFileSync(resolve(process.cwd(), "server/_core/googleSignupRoutes.ts"), "utf8");
const microsoftOAuth = readFileSync(resolve(process.cwd(), "server/_core/microsoftOAuth.ts"), "utf8");
const otpService = readFileSync(resolve(process.cwd(), "server/auth/otp.ts"), "utf8");
const oauthAdapters = readFileSync(resolve(process.cwd(), "server/auth/oauth-adapters.ts"), "utf8");

describe("verified account creation entry", () => {
  it("mounts email and federated signup before the generic auth router", () => {
    expect(serverIndex).toContain('import { registerSubscriptionSignupRoutes } from "./subscriptionSignupRoutes"');
    expect(serverIndex).toContain('import { registerGoogleSignupRoutes } from "./googleSignupRoutes"');
    expect(serverIndex).toContain("registerGoogleSignupRoutes(app)");
    expect(serverIndex).toContain("registerSubscriptionSignupRoutes(app)");
    expect(serverIndex.indexOf("registerGoogleSignupRoutes(app)")).toBeLessThan(serverIndex.indexOf('app.use("/api/auth", authRouter)'));
  });

  it("keeps new registration visibly separate from existing-account login", () => {
    expect(loginPage).toContain("تسجيل دخول");
    expect(loginPage).toContain("حساب جديد");
    expect(loginPage).toContain("أنشئ حسابًا لإدارة منشأتك.");
    expect(loginPage).toContain('type EntryMode = "login" | "signup" | "forgot"');
  });

  it("offers Google, Microsoft and verified email as new-account choices", () => {
    expect(loginPage).toContain("إنشاء حساب عبر Google");
    expect(loginPage).toContain("إنشاء حساب عبر Microsoft");
    expect(loginPage).toContain("أو التسجيل بالبريد");
    expect(loginPage).toContain('"/api/auth/signup/oauth/google"');
    expect(loginPage).toContain('url.searchParams.set("intent", "signup")');
    expect(loginPage).toContain('url.searchParams.set("businessName", businessName.trim())');
  });

  it("creates nothing before email delivery and OTP verification", () => {
    expect(loginPage).toContain('"/api/auth/subscription/start"');
    expect(loginPage).toContain('"/api/auth/subscription/verify"');
    expect(signupRoutes).toContain('app.post("/api/auth/subscription/start"');
    expect(signupRoutes).toContain('app.post("/api/auth/subscription/verify"');
    expect(signupRoutes).toContain('verifyOtp(email, code, "email_verify"');
    expect(signupRoutes.indexOf('verifyOtp(email, code, "email_verify"')).toBeLessThan(signupRoutes.indexOf("provisionVerifiedSubscriber({"));
  });

  it("uses one transactional provisioning boundary for every new identity", () => {
    expect(provisioning).toContain("pg_advisory_xact_lock");
    expect(provisioning).toContain("ACCOUNT_ALREADY_EXISTS");
    expect(provisioning).toContain("INSERT INTO tenants");
    expect(provisioning).toContain("INSERT INTO users");
    expect(provisioning).toContain("INSERT INTO tenant_memberships");
    expect(provisioning).toContain("INSERT INTO tenant_subscriptions");
    expect(provisioning).toContain("INSERT INTO legal_data_admissions");
    expect(provisioning).toContain("INSERT INTO business_activation_journeys");
    expect(provisioning).toContain("VERIFIED_SUBSCRIPTION_CREATED");
    expect(signupRoutes).not.toContain("existingAccount: true");
  });

  it("derives every persisted trial window from the exported policy constant", () => {
    expect(provisioning).toContain("SUBSCRIBER_TRIAL_DAYS");
    expect(provisioning).toContain("${SUBSCRIBER_TRIAL_DAYS} * interval '1 day'");
    expect(provisioning).not.toContain("interval '30 days'");
  });

  it("does not return internal user identifiers in the public email-signup response", () => {
    expect(signupRoutes).not.toContain("...subscriber");
    expect(signupRoutes).toContain("redirectTo: subscriber.redirectTo");
    expect(signupRoutes).toContain("planCode: subscriber.planCode");
    expect(signupRoutes).toContain("trialDays: subscriber.trialDays");
  });

  it("keeps Google signup state signed and reuses the registered callback without hijacking login", () => {
    expect(googleSignup).toContain("new SignJWT(transaction)");
    expect(googleSignup).toContain("jwtVerify(value, secretKey()");
    expect(googleSignup).toContain('app.get("/api/auth/signup/oauth/google"');
    expect(googleSignup).toContain('"/api/auth/callback/google"');
    expect(googleSignup).toContain('"/api/auth/oauth/google"');
    expect(googleSignup).toContain("clearTransactionCookie(res)");
    expect(googleSignup).toContain("next();");
    expect(googleSignup).toContain("googleOAuth.handleCallback(code, transaction.codeVerifier)");
    expect(googleSignup).toContain('provider: "google"');
    expect(googleSignup).toContain("Session cookie signing secret must contain at least 32 characters");
  });

  it("binds Microsoft signup intent and business name into its signed OIDC transaction", () => {
    expect(microsoftOAuth).toContain('intent: "login" | "signup"');
    expect(microsoftOAuth).toContain("businessName: string | null");
    expect(microsoftOAuth).toContain('req.query.intent === "signup"');
    expect(microsoftOAuth).toContain("intent,\n        businessName,");
    expect(microsoftOAuth).toContain('if (transaction.intent === "signup")');
    expect(microsoftOAuth).toContain('provider: "microsoft"');
    expect(microsoftOAuth).toContain("provisionVerifiedSubscriber({");
    expect(microsoftOAuth).toContain("payload.nonce !== transaction.nonce");
    expect(microsoftOAuth).toContain("validateMicrosoftTokenTenant");
  });

  it("keeps Microsoft logins that were already in flight compatible during rollout", () => {
    expect(microsoftOAuth).toContain('const intent = transaction.intent === "signup" ? "signup" : "login"');
    expect(microsoftOAuth).not.toContain("Missing Microsoft OAuth intent");
  });

  it("fails closed when SMTP cannot deliver instead of exposing a development code", () => {
    expect(otpService).toContain("const accepted = await sendOtpEmail(email, code)");
    expect(otpService).toContain("if (accepted)");
    expect(otpService.indexOf("if (accepted)")).toBeLessThan(otpService.indexOf("used: false, usedAt: null"));
    expect(otpService).toContain("if (!sent)");
    expect(otpService).toContain("used: true");
    expect(otpService).not.toContain("console.log(code)");
    expect(otpService).not.toContain("devCode");
  });

  it("retains three real login paths for an existing account", () => {
    expect(loginPage).toContain("الدخول عبر حساب Google");
    expect(loginPage).toContain("الدخول عبر حساب Microsoft");
    expect(loginPage).toContain("الدخول برمز البريد");
    expect(loginPage).toContain('href="/api/auth/oauth/google"');
    expect(loginPage).toContain("microsoft.data.url");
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
    expect(authEntry).toContain("استخدم 12 حرفًا على الأقل");
  });
});

it("keeps shared trial links read-only in authenticated sessions and signup interactive for visitors", () => {
  const app = readFileSync(resolve(process.cwd(), "client/src/App.tsx"), "utf8");
  const visitor = app.indexOf('if (!isLoggedIn && publicPath === "/login")');
  const active = app.indexOf('if (isLoggedIn && publicPath === "/login")');
  expect(visitor).toBeGreaterThan(0);
  expect(active).toBeGreaterThan(visitor);
  expect(app.slice(visitor, active)).toContain("<LoginPage />");
  const preview = app.slice(active, app.indexOf('if (!isLoggedIn && publicPath === "/")', active));
  expect(preview).toContain('get("mode") !== "signup"');
  expect(preview).toContain("{TRIAL_TERMS_AR}");
  expect(preview).not.toMatch(/<LoginPage|<form|termsAccepted|\/api\/auth|onSubmit/);
});
