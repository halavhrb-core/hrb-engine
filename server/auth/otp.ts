import { canIssueMail, deliverMail } from "./mailDelivery";
import crypto from "crypto";
import { recordAuditEvent } from "./auditRecorder";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { getDb } from "../db";
import { otpCodes } from "../../drizzle/schema";

const OTP_EXPIRY_MINUTES = 5;
const MAX_ATTEMPTS = 5;
const RATE_LIMIT_WINDOW_SECONDS = 60; // 1 min between sends per email
const IP_RATE_LIMIT_WINDOW_MS = 300_000; // 5 min window for IP-based limiting
const IP_MAX_REQUESTS = 10; // max 10 OTP requests per IP per 5 min

// In-memory IP rate limiter (resets on server restart — acceptable for single-instance)
const ipRequestCounts = new Map<string, { count: number; resetAt: number }>();

function checkIpRateLimit(ip: string): boolean {
  if (!ip) return true;
  const now = Date.now();
  const entry = ipRequestCounts.get(ip);
  if (!entry || now > entry.resetAt) {
    ipRequestCounts.set(ip, { count: 1, resetAt: now + IP_RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (entry.count >= IP_MAX_REQUESTS) return false;
  entry.count++;
  return true;
}

function hmacCode(code: string): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET must be configured with at least 32 characters");
  }
  return crypto.createHmac("sha256", secret).update(code).digest("hex");
}

function generateOtp(): string {
  return crypto.randomInt(100000, 999999).toString();
}

export async function requestOtp(
  email: string,
  purpose: "login" | "password_reset" | "email_verify",
  ipAddress?: string
): Promise<{ success: boolean; message: string; code?: string }> {
  if (!canIssueMail(email)) return { success: false, message: "إرسال رموز البريد غير مهيأ حاليًا" };
  const db = await getDb();
  if (!db) return { success: false, message: "Database unavailable" };

  // IP-based rate limiting
  if (ipAddress && !checkIpRateLimit(ipAddress)) {
    await recordAuditEvent({
      action: "otp_ip_rate_limited",
      entityType: "otp",
      ipAddress,
      metadata: { email, purpose },
      auditStatus: "blocked",
    });
    return { success: false, message: "تم تجاوز الحد المسموح. يرجى المحاولة لاحقاً" };
  }

  const code = generateOtp();
  const codeHash = hmacCode(code);
  // Serialize reservations across replicas. Contact the provider only after
  // commit so a slow network call never holds a connection or a lock.
  const reservation = await db.transaction(async tx => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${"madar:otp:" + email}, 0))`);
    const [recent] = await tx.select({ id: otpCodes.id }).from(otpCodes)
      .where(and(
        eq(otpCodes.email, email),
        gt(otpCodes.createdAt, sql`statement_timestamp() - ${RATE_LIMIT_WINDOW_SECONDS} * interval '1 second'`),
      )).limit(1);
    if (recent) return null;
    await tx.update(otpCodes).set({ used: true, usedAt: sql`clock_timestamp()` })
      .where(and(eq(otpCodes.email, email), eq(otpCodes.used, false)));
    // A crash or delivery failure leaves the pending code unusable.
    const [pending] = await tx.insert(otpCodes).values({
      email, codeHash, purpose, ipAddress: ipAddress || null,
      used: true, usedAt: sql`clock_timestamp()`, attempts: 0, maxAttempts: MAX_ATTEMPTS,
      createdAt: sql`statement_timestamp()`,
      expiresAt: sql`statement_timestamp() + ${OTP_EXPIRY_MINUTES} * interval '1 minute'`,
    }).returning({ id: otpCodes.id });
    return pending;
  });
  if (!reservation) return { success: false, message: "يرجى الانتظار 60 ثانية قبل إعادة الإرسال" };

  const accepted = await sendOtpEmail(email, code);
  let sent = false;
  if (accepted) {
    // A delayed provider response cannot re-enable a replaced reservation.
    const [activated] = await db.update(otpCodes).set({ used: false, usedAt: null })
      .where(and(
        eq(otpCodes.id, reservation.id),
        eq(otpCodes.used, true),
        gt(otpCodes.createdAt, sql`clock_timestamp() - ${RATE_LIMIT_WINDOW_SECONDS} * interval '1 second'`),
      )).returning({ id: otpCodes.id });
    sent = !!activated;
  }

  // Audit log
  await recordAuditEvent({
    action: "otp_requested",
    entityType: "otp",
    ipAddress,
    metadata: { email, purpose, sent },
    auditStatus: sent ? "success" : "failure",
  });

  if (!sent) {
    return {
      success: false,
      message: "تعذر إرسال رمز التحقق. تحقق من إعدادات البريد ثم أعد المحاولة",
    };
  }

  return { success: true, message: "تم إرسال رمز التحقق إلى بريدك الإلكتروني" };
}

export async function verifyOtp(
  email: string,
  code: string,
  purpose: "login" | "password_reset" | "email_verify",
  ipAddress?: string,
): Promise<{ valid: boolean; message: string }> {
  const db = await getDb();
  if (!db) return { valid: false, message: "Database unavailable" };

  const codeHash = hmacCode(code);

  type Outcome = {
    valid: boolean;
    message: string;
    action: string;
    metadata: Record<string, unknown>;
    auditStatus: "success" | "failure" | "blocked";
  };

  // Serialize consumption and attempts on the same row. A second verifier must
  // observe the first commit instead of accepting the same proof twice or
  // overwriting a concurrent attempt increment.
  const outcome = await db.transaction(async (tx): Promise<Outcome> => {
    const records = await tx
      .select()
      .from(otpCodes)
      .where(and(
        eq(otpCodes.email, email),
        eq(otpCodes.purpose, purpose),
        eq(otpCodes.used, false),
        gt(otpCodes.expiresAt, sql`statement_timestamp()`),
      ))
      .orderBy(desc(otpCodes.createdAt))
      .limit(1)
      .for("update");

    const otpRecord = records[0];
    const noValidOtp: Outcome = {
      valid: false,
      message: "رمز التحقق منتهي الصلاحية أو غير صالح",
      action: "otp_verify_failed",
      metadata: { email, purpose, reason: "no_valid_otp" },
      auditStatus: "failure",
    };
    if (!otpRecord) return noValidOtp;

    if (otpRecord.attempts >= otpRecord.maxAttempts) {
      await tx.update(otpCodes).set({ used: true, usedAt: sql`clock_timestamp()` }).where(eq(otpCodes.id, otpRecord.id));
      return {
        valid: false,
        message: "تم تجاوز الحد الأقصى للمحاولات. يرجى طلب رمز جديد",
        action: "otp_max_attempts",
        metadata: { email, purpose },
        auditStatus: "blocked",
      };
    }

    const attempts = otpRecord.attempts + 1;
    const expectedHash = Buffer.from(otpRecord.codeHash);
    const providedHash = Buffer.from(codeHash);
    const valid = expectedHash.length === providedHash.length && crypto.timingSafeEqual(expectedHash, providedHash);
    const consumed = valid || attempts >= otpRecord.maxAttempts;
    // The row lock can outlast the remaining lifetime. Recheck at the write,
    // using wall time rather than PostgreSQL's transaction start time.
    const [updated] = await tx.update(otpCodes).set({
      attempts,
      used: consumed,
      usedAt: consumed ? sql`clock_timestamp()` : null,
    }).where(and(
      eq(otpCodes.id, otpRecord.id),
      gt(otpCodes.expiresAt, sql`clock_timestamp()`),
    )).returning({ id: otpCodes.id });
    if (!updated) return noValidOtp;

    return valid ? {
      valid: true,
      message: "تم التحقق بنجاح",
      action: "otp_verified",
      metadata: { email, purpose },
      auditStatus: "success",
    } : {
      valid: false,
      message: "رمز التحقق غير صحيح",
      action: "otp_verify_failed",
      metadata: { email, purpose, reason: "wrong_code", attempt: attempts },
      auditStatus: "failure",
    };
  });

  await recordAuditEvent({
    action: outcome.action,
    entityType: "otp",
    ipAddress,
    metadata: outcome.metadata,
    auditStatus: outcome.auditStatus,
  });
  return { valid: outcome.valid, message: outcome.message };
}

export { emailConfigured as isSmtpConfigured } from "./mailDelivery";

async function sendOtpEmail(email: string, code: string) {
  return deliverMail(email, {
    subject: "مَدار الأعمال | رمز التحقق",
    text: `رمز التحقق هو ${code}. صالح لمدة ${OTP_EXPIRY_MINUTES} دقائق. لا تشاركه مع أحد.`,
    html: `<div dir="rtl" lang="ar" style="max-width:440px;font-family:Tahoma,Arial,sans-serif;padding:24px;color:#142d42">
      <h2>مَدار الأعمال</h2><p>رمز التحقق الخاص بك</p>
      <p dir="ltr" style="font-size:30px;letter-spacing:6px;font-weight:bold;text-align:center;padding:16px;background:#eef6fa">${code}</p>
      <p>صالح لمدة ${OTP_EXPIRY_MINUTES} دقائق. لا تشاركه مع أحد.</p>
      <p>إذا لم تطلب هذا الرمز، تجاهل الرسالة.</p></div>`,
  }, "madar-otp/" + crypto.randomUUID());
}
