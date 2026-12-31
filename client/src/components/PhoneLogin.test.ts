import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { normalizeMobile, normalizeSmsCode } from "./PhoneLogin";

describe("phone sign-in inputs", () => {
  it("normalizes Saudi numbers including Arabic and Persian digits", () => {
    for (const number of ["050 000 0000", "+966-50-000-0000", "٠٥٠٠٠٠٠٠٠٠", "۰۰۹۶۶۵۰۰۰۰۰۰۰۰"]) {
      expect(normalizeMobile(number)).toBe("+966500000000");
    }
  });

  it("rejects landlines, incomplete numbers, text, and mixed country prefixes", () => {
    for (const number of ["", "0110000000", "050000", "05X0000000", "+9660500000000", "+965500000000"]) {
      expect(normalizeMobile(number)).toBeNull();
    }
  });

  it("preserves leading zeroes without clipping or extracting part of a code", () => {
    expect(normalizeSmsCode("٠٠١٢")).toBe("0012");
    expect(normalizeSmsCode("۱۲۳۴۵۶۷۸")).toBe("12345678");
    for (const code of ["123", "123456789", "1234a", " 12 34 "]) {
      expect(normalizeSmsCode(code)).toBeNull();
    }
  });

  it("keeps enrollment separate and gated, and avoids persistent storage", () => {
    const source = readFileSync(new URL("./PhoneLogin.tsx", import.meta.url), "utf8");
    const settings = readFileSync(new URL("../pages/Settings.tsx", import.meta.url), "utf8");
    const login = readFileSync(new URL("../pages/LoginPage.tsx", import.meta.url), "utf8");
    expect(settings).toContain('profile?.role === "user"');
    expect(settings).toContain('modules.data.access.isPlatformOwner === false');
    expect(login).toContain("readiness.methods?.phoneOtp?.configured === true");
    expect(source).toContain("data?.phoneOtp?.configured === true");
    expect(source).toContain("linking && response.status === 403");
    expect(source).toContain('credentials: "same-origin"');
    expect(source).toContain('redirect: "error"');
    expect(source).not.toMatch(/console\.|localStorage|sessionStorage|document\.cookie/);
  });
});
