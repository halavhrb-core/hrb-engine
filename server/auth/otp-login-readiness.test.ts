import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GoogleOAuth } from "./oauth-adapters";
import { isSmtpConfigured, requestOtp } from "./otp";

const { createTransport, sendMail } = vi.hoisted(() => {
  const sendMail = vi.fn(async (_message: Record<string, string>) => ({ accepted: ["demo@example.invalid"] }));
  return { createTransport: vi.fn((_options: unknown) => ({ sendMail })), sendMail };
});
vi.mock("nodemailer", () => ({ default: { createTransport } }));
vi.mock("./auditRecorder", () => ({ recordAuditEvent: vi.fn() }));
vi.mock("../db", () => {
  const returning = async () => [{ id: 11 }];
  const ops = {
    execute: vi.fn(),
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }),
    insert: () => ({ values: () => ({ returning }) }),
    update: () => ({ set: () => ({ where: () => ({ returning }) }) }),
  };
  return { getDb: async () => ({ ...ops, transaction: (fn: (tx: typeof ops) => Promise<unknown>) => fn(ops) }) };
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("Email OTP delivery", () => {
  const email = "demo@example.invalid";
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("HRB_APP_SCOPE", "business");
    vi.stubEnv("VITE_HRB_APP_SCOPE", "business");
    vi.stubEnv("HRB_MADAR_MAIL_MODE", "enabled");
    vi.stubEnv("JWT_SECRET", "synthetic-test-key-at-least-thirty-two-characters");
    vi.stubEnv("SMTP_HOST", "smtp.example.invalid");
    vi.stubEnv("SMTP_PORT", "587");
    vi.stubEnv("SMTP_USER", "sender@example.invalid");
    vi.stubEnv("SMTP_PASS", "synthetic");
    vi.stubEnv("SMTP_FROM", "");
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("RESEND_FROM", "");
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

  it("sends a single idempotent API request with no code in its subject", async () => {
    vi.stubEnv("SMTP_HOST", "");
    vi.stubEnv("RESEND_FROM", "no-reply@madar.hrb.it.com");
    vi.stubEnv("RESEND_API_KEY", "synthetic");
    const api = vi.fn(async (_url: string, _opts: RequestInit) => Response.json({ id: "receipt" }));
    vi.stubGlobal("fetch", api);
    expect((await requestOtp(email, "login")).success).toBe(true);
    expect(api).toHaveBeenCalledTimes(1);
    const [url, opts] = api.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(opts).toMatchObject({ method: "POST", redirect: "error" });
    expect(new Headers(opts.headers).get("idempotency-key")).toBeTruthy();
    const message = JSON.parse(String(opts.body));
    expect(message.from).toBe("no-reply@madar.hrb.it.com");
    expect(message.to).toEqual([email]);
    expect(message.subject).not.toMatch(/\d{6}/);
    expect(message.text).toMatch(/\d{6}/);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it.each([[200, ""], [403, "id"], [500, "id"]])("rejects API status %i without confirmed acceptance", async (status, id) => {
    vi.stubEnv("SMTP_HOST", "");
    vi.stubEnv("RESEND_FROM", "no-reply@madar.hrb.it.com");
    vi.stubEnv("RESEND_API_KEY", "synthetic");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ id }, { status: Number(status) })));
    expect((await requestOtp(email, "login")).success).toBe(false);
  });

  it("never falls back after an ambiguous SMTP response and gates trial senders", async () => {
    vi.stubEnv("RESEND_FROM", "no-reply@madar.hrb.it.com");
    vi.stubEnv("RESEND_API_KEY", "synthetic");
    const api = vi.fn();
    vi.stubGlobal("fetch", api);
    sendMail.mockResolvedValueOnce({ accepted: ["other@example.invalid"] });
    expect((await requestOtp(email, "login")).success).toBe(false);
    vi.stubEnv("SMTP_FROM", "HRB <onboarding@resend.dev>");
    expect(isSmtpConfigured()).toBe(false);
    vi.stubEnv("SMTP_HOST", "");
    vi.stubEnv("RESEND_FROM", "onboarding@resend.dev");
    expect(isSmtpConfigured()).toBe(false);
    expect((await requestOtp(email, "email_verify")).success).toBe(false);
    expect(api).not.toHaveBeenCalled();
    expect(sendMail).toHaveBeenCalledTimes(1);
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
