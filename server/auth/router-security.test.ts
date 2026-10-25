import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const routerSource = readFileSync(
  new URL("./router.ts", import.meta.url),
  "utf8",
);
const otpSource = readFileSync(new URL("./otp.ts", import.meta.url), "utf8");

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
    expect(routerSource).toMatch(
      /checkRouteAccess\(\s*payload\.role,\s*route,\s*payload\.tenantId,\s*payload\.userId,?\s*\)/,
    );
    expect(routerSource).not.toContain('permissions.includes("*")');
    expect(routerSource).toContain(
      "const authorization = await resolveCurrentTenantPermissions(payload)",
    );
    expect(routerSource).not.toMatch(
      /getUserPermissions\(\s*(?:payload\.role|user\.role)/,
    );
  });

  it("binds OTP verification to login purpose and the newest code", () => {
    expect(routerSource).toContain('verifyOtp(email, code, "login"');
    expect(otpSource).toContain("eq(otpCodes.purpose, purpose)");
    expect(otpSource).toContain("orderBy(desc(otpCodes.createdAt))");
  });

  it("exposes a distinct OTP request endpoint without trusting spoofed client IPs", () => {
    expect(routerSource).toContain('authRouter.post("/request-otp", requestLoginOtp)');
    expect(routerSource).toContain("return req.ip || req.socket.remoteAddress || \"\"");
    expect(routerSource).not.toContain("req.headers[\"x-forwarded-for\"]");
  });

  it("keeps platform statistics behind the immutable platform-owner identity boundary", () => {
    expect(routerSource).toContain(
      'authRouter.get("/stats", async (req: Request',
    );
    expect(routerSource).toContain(
      "isPlatformOwnerIdentity({ id: payload.userId, role: payload.role })",
    );
    expect(routerSource).not.toContain(
      'payload.role !== "admin" || payload.tenantId !== "default"',
    );
    expect(routerSource).toContain("Platform owner access required");
  });

  it("fails closed instead of fabricating zero platform statistics", () => {
    expect(routerSource).toContain('readiness: "UNAVAILABLE"');
    expect(routerSource).toContain('res.status(503).json({');
    expect(routerSource).not.toContain(
      'return res.json({ users: 0, sessions: 0, tenants: 0, uptime: "N/A" });',
    );
    expect(routerSource).not.toMatch(
      /catch\s*\{[\s\S]*?users:\s*0,[\s\S]*?activeSessions:\s*0/,
    );
  });
});

