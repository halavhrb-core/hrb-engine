import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const routerSource = readFileSync(new URL("./router.ts", import.meta.url), "utf8");
const otpSource = readFileSync(new URL("./otp.ts", import.meta.url), "utf8");
const loginSource = readFileSync(new URL("../../client/src/pages/Login.tsx", import.meta.url), "utf8");

describe("auth route security invariants", () => {
  it("forbids public account creation from OTP or OAuth callbacks", () => {
    expect(routerSource).not.toContain("db.insert(users).values");
    expect(routerSource).toContain("account_not_provisioned");
  });

  it("keeps refresh credentials out of JSON and redirect URLs", () => {
    expect(routerSource).not.toContain("refreshToken: session.refreshToken");
    expect(routerSource).not.toContain("?access_token=");
    expect(routerSource).not.toContain("devCode");
    expect(routerSource).toContain("req.cookies?.[REFRESH_COOKIE_NAME]");
    expect(routerSource).toContain("httpOnly: true");
  });

  it("uses the canonical fail-closed route permission resolver", () => {
    expect(routerSource).toContain("checkRouteAccess(payload.role, route, payload.tenantId)");
    expect(routerSource).not.toContain('permissions.includes("*")');
  });

  it("binds OTP verification and invalidation to one purpose and the newest code", () => {
    expect(routerSource).toContain('verifyOtp(email, code, "login"');
    expect(otpSource.match(/eq\(otpCodes\.purpose, purpose\)/g)?.length).toBeGreaterThanOrEqual(3);
    expect(otpSource).toContain("orderBy(desc(otpCodes.createdAt))");
    expect(otpSource).toContain("A login request must not cancel an active password-reset");
  });

  it("keeps platform statistics behind the platform-owner boundary", () => {
    expect(routerSource).toContain('authRouter.get("/stats", async (req: Request');
    expect(routerSource).toContain("isPlatformOwnerIdentity({ id: payload.userId, role: payload.role })");
    expect(routerSource).not.toContain('payload.tenantId !== "default"');
    expect(routerSource).toContain('Platform owner access required');
  });

  it("protects commercial-registration data behind the platform-owner boundary", () => {
    expect(routerSource).toContain('authRouter.get("/verify-cr", async (req: Request');
    expect(routerSource.match(/Platform owner access required/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("forbids simulated signup and browser refresh-token storage", () => {
    expect(loginSource).not.toContain("localStorage.setItem('hrb_refresh'");
    expect(loginSource).not.toContain("data.devCode");
    expect(loginSource).not.toContain("سيتم التسجيل كمنشأة جديدة");
    expect(loginSource).toContain("التسجيل الذاتي غير متاح حالياً");
  });

  it("routes Apple form_post through the bounded shared OAuth callback", () => {
    expect(routerSource).not.toContain("(authRouter as any).handle(req, res)");
    expect(routerSource).toContain('completeOAuthCallback(req, res, "apple"');
    expect(routerSource).toContain("saved.provider !== provider");
    expect(routerSource).toContain('auth_error=invalid_verifier');
  });
});
