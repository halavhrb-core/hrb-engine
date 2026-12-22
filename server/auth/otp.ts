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

  // All persisted OTP times use the same PostgreSQL clock, across app hosts
  // and database sessions with different time zones.
  const recentOtp = await db
    .select()
    .from(otpCodes)
    .where(
      and(
        eq(otpCodes.email, email),
        gt(otpCodes.createdAt, sql`statement_timestamp() - ${RATE_LIMIT_WINDOW_SECONDS} * interval '1 second'`)
      )
    )
    .limit(1);

  if (recentOtp.length > 0) {
    return { success: false, message: "يرجى الانتظار 60 ثانية قبل إعادة الإرسال" };
  }

  // Invalidate previous unused OTPs for this email
  await db
    .update(otpCodes)
    .set({ used: true, usedAt: sql`clock_timestamp()` })
    .where(and(eq(otpCodes.email, email), eq(otpCodes.used, false)));

  const code = generateOtp();
  const codeHash = hmacCode(code);

  await db.insert(otpCodes).values({
    email,
    codeHash,
    purpose,
    createdAt: sql`statement_timestamp()`,
    expiresAt: sql`statement_timestamp() + ${OTP_EXPIRY_MINUTES} * interval '1 minute'`,
    ipAddress: ipAddress || null,
    attempts: 0,
    maxAttempts: MAX_ATTEMPTS,
    used: false,
  });

  // Delivery is mandatory. Never print the code, including in development.
  const sent = await sendOtpEmail(email, code);

  // Audit log
  await recordAuditEvent({
    action: "otp_requested",
    entityType: "otp",
    ipAddress,
    metadata: { email, purpose, sent },
    auditStatus: sent ? "success" : "failure",
  });

  if (!sent) {
    // Fail closed: a code that was not delivered must never authorize a login.
    await db.update(otpCodes).set({ used: true, usedAt: sql`clock_timestamp()` }).where(and(
      eq(otpCodes.email, email), eq(otpCodes.purpose, purpose),
      eq(otpCodes.codeHash, codeHash), eq(otpCodes.used, false),
    ));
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

const mailbox = /^[^\s@<>,;:"]+@[^\s@<>,;:"]+\.[^\s@<>,;:"]+$/;

function smtpConfig(recipient?: string) {
  const host = process.env.SMTP_HOST?.trim();
  const portText = process.env.SMTP_PORT?.trim() || "587";
  const port = Number(portText);
  if (!host || /[\s/@\\?#]/.test(host) || !/^\d{1,5}$/.test(portText) ||
      port < 1 || port > 65535) return null;

  // Mailpit-style capture is restricted to development and loopback only.
  const localCapture = !!recipient && process.env.NODE_ENV !== "production" &&
    process.env.HRB_TEST_SMTP_CAPTURE === "true" &&
    (host === "127.0.0.1" || host === "localhost") &&
    recipient.toLowerCase() === process.env.HRB_TEST_EMAIL_RECIPIENT?.toLowerCase();
  if (localCapture) return { host, port, from: "otp@example.invalid", auth: undefined };

  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS;
  if (!user || /[\r\n]/.test(user) || !pass?.trim()) return null;
  // Some services use an API key name as the SMTP username. They need an
  // explicit sender. Never invent an address on an unrelated domain.
  const from = process.env.SMTP_FROM?.trim() || user;
  const address = from.match(/^[^<>\r\n]*<([^<>]+)>$/)?.[1] ?? from;
  if (!mailbox.test(address)) return null;
  return { host, port, from, auth: { user, pass } };
}

export function isSmtpConfigured(): boolean {
  return smtpConfig() !== null;
}

async function sendOtpEmail(email: string, code: string): Promise<boolean> {
  const config = smtpConfig(email);
  if (!config || !mailbox.test(email)) return false;
  const secure = config.port === 465;

  try {
    // Dynamic import to avoid bundling issues
    const { default: nodemailer } = await import("nodemailer");
    const transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure,
      // Port 465 starts inside TLS. Other real relays must offer STARTTLS.
      requireTLS: !!config.auth && !secure,
      tls: { rejectUnauthorized: true, minVersion: "TLSv1.2" },
      auth: config.auth,
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 10000,
    });

    const result = await transporter.sendMail({
      from: config.from,
      to: email,
      subject: "HRB ENGINE — رمز التحقق",
      text: `رمز التحقق الخاص بك هو ${code}. صالح لمدة ${OTP_EXPIRY_MINUTES} دقائق فقط.`,
      html: `<div dir="rtl" style="font-family:sans-serif;max-width:400px;margin:0 auto;padding:20px;">
        <div style="background:#0f172a;border-radius:12px;padding:30px;text-align:center;">
          <h2 style="color:#f1f5f9;">HRB ENGINE</h2>
          <p style="color:#94a3b8;font-size:14px;">رمز التحقق الخاص بك</p>
          <div style="background:#1e293b;border-radius:8px;padding:20px;margin:20px 0;">
            <span style="font-size:32px;font-weight:bold;color:#3b82f6;letter-spacing:8px;">${code}</span>
          </div>
          <p style="color:#94a3b8;font-size:12px;">صالح لمدة 5 دقائق فقط</p>
        </div>
      </div>`,
    });
    return result.accepted.length === 1;
  } catch {
    console.error("[OTP-ERROR] SMTP send failed; details redacted");
    return false;
  }
}
