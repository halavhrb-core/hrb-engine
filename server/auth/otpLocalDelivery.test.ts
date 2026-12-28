import { inbox } from "../testing/otpInbox";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isSmtpConfigured, requestOtp, verifyOtp } from "./otp";

const { getDb, audit } = vi.hoisted(() => ({ getDb: vi.fn(), audit: vi.fn() }));
vi.mock("../db", () => ({ getDb }));
vi.mock("./auditRecorder", () => ({ recordAuditEvent: audit }));

// Only persistence is simulated. The SQL predicates and locks are covered in
// otp-concurrency.db.test.ts. This fixture represents one address and purpose.
type Reservation = {
  used: boolean;
  codeHash: string;
  attempts: number;
  maxAttempts: number;
};
function singleReservation() {
  let row: Reservation | undefined;
  const returning = () => [{ id: 1 }];
  const tx = {
    execute: vi.fn(),
    select: () => ({
      from: () => ({
        where: () => ({
          limit: () => (row ? [{ id: 1 }] : []),
          orderBy: () => ({
            limit: () => ({
              for: () => (row && !row.used ? [{ id: 1, ...row }] : []),
            }),
          }),
        }),
      }),
    }),
    insert: () => ({
      values: (values: Reservation) => {
        row = { ...values };
        return { returning };
      },
    }),
    update: () => ({
      set: (changes: Partial<Reservation>) => ({
        where: () => {
          if (row) Object.assign(row, changes);
          return { returning };
        },
      }),
    }),
  };
  return {
    ...tx,
    transaction: (run: (db: typeof tx) => Promise<unknown>) => run(tx),
  };
}

const recipient = "subscriber@example.invalid";
describe("Madar subscriber OTP through a loopback-only SMTP inbox", () => {
  const api = vi.fn();
  beforeEach(() => {
    getDb.mockResolvedValue(singleReservation());
    vi.stubGlobal("fetch", api);
    for (const key of [
      "SMTP_USER",
      "SMTP_PASS",
      "SMTP_FROM",
      "RESEND_API_KEY",
      "RESEND_FROM",
    ])
      vi.stubEnv(key, "");
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("HRB_APP_SCOPE", "business");
    vi.stubEnv("JWT_SECRET", "synthetic-local-delivery-test-only-secret");
    vi.stubEnv("SMTP_HOST", "127.0.0.1");
    vi.stubEnv("HRB_TEST_SMTP_CAPTURE", "true");
    vi.stubEnv("HRB_TEST_EMAIL_RECIPIENT", recipient);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    const externalRequests = api.mock.calls.length;
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    expect(externalRequests).toBe(0);
  });

  it("delivers once, rejects a wrong code, accepts the received proof once and rejects reuse", async () => {
    const received = await inbox(recipient);
    const result = await requestOtp(recipient, "email_verify");
    expect(result.success).toBe(true);
    expect(received.proof.length).toBe(6);
    expect(JSON.stringify(result).includes(received.proof)).toBe(false);
    expect((await requestOtp(recipient, "email_verify")).success).toBe(false);
    expect(received.messages).toBe(1);
    expect((await verifyOtp(recipient, "000000", "email_verify")).valid).toBe(
      false
    );
    expect(
      (await verifyOtp(recipient, received.proof, "email_verify")).valid
    ).toBe(true);
    expect(
      (await verifyOtp(recipient, received.proof, "email_verify")).valid
    ).toBe(false);
    expect(JSON.stringify(audit.mock.calls).includes(received.proof)).toBe(
      false
    );
  });

  it.each(["recipient", "message"] as const)(
    "keeps the proof unusable after SMTP rejects the %s",
    async refuse => {
      const received = await inbox(recipient, refuse);
      const result = await requestOtp(recipient, "email_verify");
      expect(result.success).toBe(false);
      expect(received.connections).toBe(1);
      expect(received.messages).toBe(refuse === "message" ? 1 : 0);
      expect(audit.mock.calls[0]?.[0]?.auditStatus).toBe("failure");
      if (refuse === "message") {
        expect(received.proof.length).toBe(6);
        expect(
          (await verifyOtp(recipient, received.proof, "email_verify")).valid
        ).toBe(false);
        expect(
          JSON.stringify(vi.mocked(console.error).mock.calls).includes(
            received.proof
          )
        ).toBe(false);
      }
    }
  );

  it("blocks other addresses and disables capture in production before reserving or connecting", async () => {
    const received = await inbox(recipient);
    expect(isSmtpConfigured()).toBe(false);
    expect(
      (await requestOtp("other@example.invalid", "email_verify")).success
    ).toBe(false);
    vi.stubEnv("NODE_ENV", "production");
    expect((await requestOtp(recipient, "email_verify")).success).toBe(false);
    expect(getDb).not.toHaveBeenCalled();
    expect(received.connections).toBe(0);
  });
});
