import { randomUUID, createHmac } from "node:crypto";
import pg from "pg";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { verifyOtp, requestOtp } from "./otp";

vi.mock("./auditRecorder", () => ({ recordAuditEvent: vi.fn(async () => undefined) }));

const databaseUrl = process.env.DATABASE_URL;
const suite = databaseUrl ? describe : describe.skip;
const prefix = `otp-concurrency-${randomUUID()}`;
const secret = "synthetic-otp-concurrency-secret-at-least-32-characters";
const pool = new pg.Pool({ connectionString: databaseUrl });
const emails: string[] = [];
const mailFetch = vi.fn<typeof fetch>();

function mockResend(status: 200 | 503) {
  vi.stubEnv("RESEND_API_KEY", "synthetic-test-key");
  vi.stubEnv("RESEND_FROM", "otp@example.invalid");
  mailFetch.mockImplementation(async () =>
    new Response(status === 200 ? JSON.stringify({ id: "test-receipt" }) : null, { status })
  );
}

suite("OTP one-time verification under concurrent requests", () => {
  beforeAll(() => {
    const url = new URL(databaseUrl!);
    if (!/test|verify|acceptance|e2e/.test(url.pathname.toLowerCase())) {
      throw new Error("DISPOSABLE_DATABASE_REQUIRED");
    }
  });

  beforeEach(() => {
    // Never inherit a real provider or contact an external service.
    vi.stubGlobal("fetch", mailFetch);
    vi.stubEnv("SMTP_HOST", "");
    vi.stubEnv("HRB_TEST_SMTP_CAPTURE", "false");
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("RESEND_FROM", "");
    vi.stubEnv("JWT_SECRET", secret);
  });

  afterEach(() => {
    mailFetch.mockReset();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  afterAll(async () => {
    if (emails.length) await pool.query("DELETE FROM otp_codes WHERE email = ANY($1::text[])", [emails]);
    await pool.end();
  });

  async function seed(label: string, purpose = "login", expired = false) {
    const email = `${prefix}-${label}@example.invalid`;
    emails.push(email);
    const hash = createHmac("sha256", secret).update("123456").digest("hex");
    await pool.query(
      "INSERT INTO otp_codes(email,code_hash,purpose,expires_at,attempts,max_attempts,used) VALUES($1,$2,$3,$4,0,5,false)",
      [email, hash, purpose, new Date(Date.now() + (expired ? -60000 : 60000))],
    );
    return email;
  }

  it("accepts a correct code exactly once across sixteen concurrent verifications", async () => {
    const email = await seed("replay");
    const results = await Promise.all(Array.from({ length: 16 }, () => verifyOtp(email, "123456", "login")));
    expect(results.filter(result => result.valid)).toHaveLength(1);
    const row = (await pool.query("SELECT used,attempts FROM otp_codes WHERE email=$1", [email])).rows[0];
    expect(row).toMatchObject({ used: true, attempts: 1 });
  });

  it("caps failed attempts at five even when twelve requests arrive together", async () => {
    const email = await seed("attempts");
    const results = await Promise.all(Array.from({ length: 12 }, () => verifyOtp(email, "654321", "login")));
    expect(results.every(result => !result.valid)).toBe(true);
    const row = (await pool.query("SELECT used,attempts FROM otp_codes WHERE email=$1", [email])).rows[0];
    expect(row).toMatchObject({ used: true, attempts: 5 });
    expect((await verifyOtp(email, "123456", "login")).valid).toBe(false);
  });

  it("does not consume a code through a different purpose", async () => {
    const email = await seed("purpose", "email_verify");
    expect((await verifyOtp(email, "123456", "login")).valid).toBe(false);
    expect((await verifyOtp(email, "123456", "email_verify")).valid).toBe(true);
  });

  it("preserves an outstanding proof without reserving a new code when mail is unconfigured", async () => {
    const email = await seed("unconfigured");
    await pool.query("UPDATE otp_codes SET created_at=now()-interval '2 minutes' WHERE email=$1", [email]);
    expect((await requestOtp(email, "login")).success).toBe(false);
    expect(mailFetch).not.toHaveBeenCalled();
    const rows = (await pool.query("SELECT used,used_at,attempts FROM otp_codes WHERE email=$1", [email])).rows;
    expect(rows).toEqual([{ used: false, used_at: null, attempts: 0 }]);
    expect((await verifyOtp(email, "123456", "login")).valid).toBe(true);
  });

  it("invalidates both codes after a Resend 503 and leaves another email untouched", async () => {
    mockResend(503);
    const email = await seed("delivery");
    const other = await seed("other-email");
    await pool.query("UPDATE otp_codes SET created_at=now()-interval '2 minutes' WHERE email=$1", [email]);
    expect((await requestOtp(email, "login")).success).toBe(false);
    expect(mailFetch).toHaveBeenCalledTimes(1);
    expect(mailFetch.mock.calls[0][0]).toBe("https://api.resend.com/emails");
    const rows = (await pool.query("SELECT used,used_at FROM otp_codes WHERE email=$1", [email])).rows;
    expect(rows).toHaveLength(2);
    expect(rows.every(row => row.used && row.used_at)).toBe(true);
    const untouched = (await pool.query("SELECT used,attempts FROM otp_codes WHERE email=$1", [other])).rows[0];
    expect(untouched).toMatchObject({ used: false, attempts: 0 });
  });

  it("sends once for ten concurrent requests to the same email", async () => {
    mockResend(200);
    const email = `${prefix}-concurrent-send@example.invalid`;
    emails.push(email);
    const results = await Promise.all(Array.from({ length: 10 }, () => requestOtp(email, "login")));
    expect(mailFetch).toHaveBeenCalledTimes(1);
    expect(results.filter(result => result.success)).toHaveLength(1);
    expect(results.filter(result => !result.success && result.message.includes("60"))).toHaveLength(9);
    expect(results.every(result => result.code === undefined)).toBe(true);
    const rows = (await pool.query("SELECT used,used_at,attempts FROM otp_codes WHERE email=$1", [email])).rows;
    expect(rows).toEqual([{ used: false, used_at: null, attempts: 0 }]);
  });

  it("rejects a malformed stored hash without accepting it or throwing", async () => {
    const email = await seed("malformed-hash");
    await pool.query("UPDATE otp_codes SET code_hash='invalid' WHERE email=$1", [email]);
    expect((await verifyOtp(email, "123456", "login")).valid).toBe(false);
  });

  it("rejects expired codes", async () => {
    const email = await seed("expired", "login", true);
    expect((await verifyOtp(email, "123456", "login")).valid).toBe(false);
  });
});
