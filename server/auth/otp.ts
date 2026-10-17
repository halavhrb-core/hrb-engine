import crypto from "crypto";
import { recordAuditEvent } from "./auditRecorder";
import { and, eq, gt, sql } from "drizzle-orm";
import { getDb } from "../db";
import { otpCodes } from "../../drizzle/schema";

const OTP_EXPIRY_MINUTES = 5;
const MAX_ATTEMPTS = 5;
const RATE_LIMIT_WINDOW_MS = 60_000; // 1 min between sends per email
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

  // Rate limiting: check last OTP sent to this email
  const recentOtp = await db
    .select()
    .from(otpCodes)
    .where(
      and(
        eq(otpCodes.email, email),
        gt(otpCodes.createdAt, new Date(Date.now() - RATE_LIMIT_WINDOW_MS))
      )
    )
    .limit(1);

  if (recentOtp.length > 0) {
    return { success: false, message: "يرجى الانتظار 60 ثانية قبل إعادة الإرسال" };
  }

  // Invalidate previous unused OTPs for this email
  await db
    .update(otpCodes)
    .set({ used: true })
    .where(and(eq(otpCodes.email, email), eq(otpCodes.used, false)));

  const code = generateOtp();
  const codeHash = hmacCode(code);
  const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

  await db.insert(otpCodes).values({
    email,
    codeHash,
    purpose,
    expiresAt,
    ipAddress: ipAddress || null,
    attempts: 0,
    maxAttempts: MAX_ATTEMPTS,
    used: false,
  });

  // Send OTP via SMTP (or log in dev mode)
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
    await db.update(otpCodes).set({ used: true }).where(eq(otpCodes.codeHash, codeHash));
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

  // Select and consume in one PostgreSQL statement. FOR UPDATE SKIP LOCKED
  // ensures two concurrent submissions cannot both authorize with one code.
  // Wrong submissions increment the bounded counter in that same statement.
  const result = await db.execute(sql`
    WITH candidate AS (
      SELECT id
      FROM otp_codes
      WHERE lower(email) = ${email.toLowerCase()}
        AND purpose = ${purpose}
        AND used = false
        AND expires_at > now()
        AND attempts < max_attempts
      ORDER BY created_at DESC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    UPDATE otp_codes AS otp
    SET attempts = otp.attempts + 1,
        used = CASE
          WHEN otp.code_hash = ${codeHash} THEN true
          WHEN otp.attempts + 1 >= otp.max_attempts THEN true
          ELSE false
        END
    FROM candidate
    WHERE otp.id = candidate.id
    RETURNING
      otp.id,
      (otp.code_hash = ${codeHash}) AS matched,
      otp.attempts,
      otp.max_attempts
  `);

  const row = result.rows[0] as
    | { id: number; matched: boolean; attempts: number | string; max_attempts: number | string }
    | undefined;

  if (!row) {
    await recordAuditEvent({
      action: "otp_verify_failed",
      entityType: "otp",
      ipAddress,
      metadata: { email, purpose, reason: "no_valid_otp_or_concurrent_consumption" },
      auditStatus: "failure",
    });
    return { valid: false, message: "رمز التحقق منتهي الصلاحية أو غير صالح" };
  }

  const attempts = Number(row.attempts);
  const maxAttempts = Number(row.max_attempts);
  if (!row.matched) {
    const exhausted = attempts >= maxAttempts;
    await recordAuditEvent({
      action: exhausted ? "otp_max_attempts" : "otp_verify_failed",
      entityType: "otp",
      ipAddress,
      metadata: {
        email,
        purpose,
        reason: exhausted ? "max_attempts" : "wrong_code",
        attempt: attempts,
      },
      auditStatus: exhausted ? "blocked" : "failure",
    });
    return {
      valid: false,
      message: exhausted
        ? "تم تجاوز الحد الأقصى للمحاولات. يرجى طلب رمز جديد"
        : "رمز التحقق غير صحيح",
    };
  }

  await recordAuditEvent({
    action: "otp_verified",
    entityType: "otp",
    ipAddress,
    metadata: { email, purpose },
    auditStatus: "success",
  });

  return { valid: true, message: "تم التحقق بنجاح" };
}

async function sendOtpEmail(email: string, code: string): Promise<boolean> {
  const smtpHost = process.env.SMTP_HOST;
  const smtpPort = parseInt(process.env.SMTP_PORT || "587");
  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS;
  const smtpFrom = process.env.SMTP_FROM || "noreply@hrb-engine.com";

  // Mailpit-style capture is restricted to development and loopback only.
  // Real SMTP still requires credentials, including in production.
  const localCapture = process.env.NODE_ENV !== "production" &&
    process.env.HRB_TEST_SMTP_CAPTURE === "true" &&
    (smtpHost === "127.0.0.1" || smtpHost === "localhost") &&
    email.toLowerCase() === process.env.HRB_TEST_EMAIL_RECIPIENT?.toLowerCase();
  if (!smtpHost || (!localCapture && (!smtpUser || !smtpPass))) {
    return false; // A code without a delivery path must never authorize login.
  }

  try {
    // Dynamic import to avoid bundling issues
    const nodemailer = await import("nodemailer");
    const transporter = (nodemailer as any).default.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      ...(localCapture ? {} : { auth: { user: smtpUser, pass: smtpPass } }),
    });

    await transporter.sendMail({
      from: smtpFrom,
      to: email,
      subject: `HRB ENGINE — رمز التحقق: ${code}`,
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
    return true;
  } catch {
    console.error("[OTP-ERROR] SMTP send failed; details redacted");
    return false;
  }
}
