import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GoogleOAuth } from "./oauth-adapters";
import { isSmtpConfigured, requestOtp } from "./otp";

const { createTransport, sendMail } = vi.hoisted(() => {
  const sendMail = vi.fn(async (_message: Record<string, string>) => ({ accepted: ["demo@example.invalid"] }));
  return { createTransport: vi.fn((_options: unknown) => ({ sendMail })), sendMail };
});
vi.mock("nodemailer", () => ({ default: { createTransport } }));
vi.mock("./auditRecorder", () => ({ recordAuditEvent: vi.fn() }));
vi.mock("../db", () => ({
  getDb: async () => ({
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }),
    insert: () => ({ values: async () => undefined }),
    update: () => ({ set: () => ({ where: async () => undefined }) }),
  }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("Email OTP delivery", () => {
  const email = "demo@example.invalid";
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("JWT_SECRET", "synthetic-test-key-at-least-thirty-two-characters");
    vi.stubEnv("SMTP_HOST", "smtp.example.invalid");
    vi.stubEnv("SMTP_PORT", "587");
    vi.stubEnv("SMTP_USER", "sender@example.invalid");
    vi.stubEnv("SMTP_PASS", "synthetic");
    vi.stubEnv("SMTP_FROM", "");
  });

  it.each(["587", "465"])("requires encrypted delivery on port %s and keeps OTPs out of subjects", async port => {
    vi.stubEnv("SMTP_PORT", port);
    expect(isSmtpConfigured()).toBe(true);
    expect((await requestOtp(email, "login")).success).toBe(true);
    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({
      secure: port === "465", requireTLS: port !== "465",
      tls: expect.objectContaining({ rejectUnauthorized: true }),
    }));
    const message = sendMail.mock.calls[0][0];
    expect(message.from).toBe("sender@example.invalid");
    expect(message.subject).not.toMatch(/\d{6}/);
    expect(message.text).toMatch(/\d{6}/);
  });

  it("rejects invalid ports and requires an explicit sender for SMTP API usernames", () => {
    for (const port of ["0", "587plain", "65536"]) {
      vi.stubEnv("SMTP_PORT", port);
      expect(isSmtpConfigured()).toBe(false);
    }
    vi.stubEnv("SMTP_PORT", "587");
    vi.stubEnv("SMTP_USER", "apikey");
    expect(isSmtpConfigured()).toBe(false);
    vi.stubEnv("SMTP_FROM", "HRB <sender@example.invalid>");
    expect(isSmtpConfigured()).toBe(true);
  });

  it("rejects empty SMTP acceptance and restricts capture to one development recipient", async () => {
    sendMail.mockResolvedValueOnce({ accepted: [] });
    expect((await requestOtp(email, "login")).success).toBe(false);
    vi.stubEnv("SMTP_HOST", "127.0.0.1");
    vi.stubEnv("SMTP_PASS", "");
    vi.stubEnv("HRB_TEST_SMTP_CAPTURE", "true");
    vi.stubEnv("HRB_TEST_EMAIL_RECIPIENT", email);
    expect((await requestOtp(email, "login")).success).toBe(false);
    vi.stubEnv("NODE_ENV", "test");
    expect(isSmtpConfigured()).toBe(false);
    expect((await requestOtp("other@example.invalid", "login")).success).toBe(false);
    expect((await requestOtp(email, "login")).success).toBe(true);
    expect(createTransport).toHaveBeenCalledTimes(2);
  });
});

describe("Google login callback readiness", () => {
  it("uses a single canonical callback and rejects invalid production origins", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("GOOGLE_CLIENT_ID", "example");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "synthetic");
    vi.stubEnv("PUBLIC_APP_URL", "https://hrb.it.com/");
    for (const base of ["", "https://hrb.it.com", "https://hrb.it.com/"]) {
      vi.stubEnv("APP_URL", base);
      const auth = new URL(new GoogleOAuth().getAuthUrl("state", "verifier"));
      expect(auth.searchParams.get("redirect_uri")).toBe("https://hrb.it.com/api/auth/callback/google");
      expect(auth.searchParams.get("code_challenge_method")).toBe("S256");
    }
    for (const base of ["http://hrb.it.com", "https://other.invalid", "https://hrb.it.com/path", "http://localhost:3000"]) {
      vi.stubEnv("APP_URL", base);
      expect(new GoogleOAuth().isConfigured()).toBe(false);
    }
  });
});
