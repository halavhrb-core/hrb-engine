import { randomUUID } from "crypto";
import type { Request, Response, NextFunction } from "express";
import { getCurrentTraceContext } from "./observability";

/**
 * HRB Error Handler — يمنع تسريب SQL أو تفاصيل الخادم للمستخدم.
 * يعرض رسالة عربية مختصرة مع correlation_id.
 * يسجل كودًا مصنفًا ومعرّف ارتباط فقط. رسائل الاستثناء وstack/cause قد تحمل
 * بيانات أو عناوين اتصال، ولذلك لا تُرسل إلى السجل أصلًا.
 */

export function generateCorrelationId(): string {
  return (
    getCurrentTraceContext()?.correlationId ??
    randomUUID().split("-")[0].toUpperCase()
  );
}

// رسائل خطأ عربية مختصرة حسب الكود
const ARABIC_MESSAGES: Record<string, string> = {
  UNAUTHORIZED: "يرجى تسجيل الدخول للمتابعة.",
  FORBIDDEN: "ليس لديك صلاحية للوصول إلى هذه البيانات.",
  NOT_FOUND: "البيانات المطلوبة غير موجودة.",
  BAD_REQUEST: "البيانات المُرسلة غير صحيحة، يرجى المراجعة.",
  INTERNAL_SERVER_ERROR: "حدث خطأ داخلي، يرجى المحاولة لاحقاً.",
  DB_CONNECTION: "قاعدة البيانات غير متاحة حالياً.",
  TIMEOUT: "انتهت مهلة الاتصال، يرجى المحاولة لاحقاً.",
  DEFAULT: "حدث خطأ غير متوقع.",
};

export function sanitizeError(
  err: unknown,
  correlationId: string,
): {
  userMessage: string;
  correlationId: string;
  code: string;
} {
  const e = err as Record<string, unknown>;

  // تحديد كود الخطأ
  let code = "DEFAULT";
  const msg = String(e?.message ?? "").toLowerCase();
  const errCode = String(e?.code ?? "").toUpperCase();

  if (errCode === "UNAUTHORIZED" || msg.includes("unauthorized"))
    code = "UNAUTHORIZED";
  else if (errCode === "FORBIDDEN" || msg.includes("forbidden"))
    code = "FORBIDDEN";
  else if (errCode === "NOT_FOUND" || msg.includes("not found"))
    code = "NOT_FOUND";
  else if (errCode === "BAD_REQUEST" || msg.includes("bad request"))
    code = "BAD_REQUEST";
  else if (
    msg.includes("ssl") ||
    msg.includes("connection") ||
    msg.includes("econnrefused") ||
    msg.includes("database")
  )
    code = "DB_CONNECTION";
  else if (msg.includes("timeout") || errCode === "ETIMEDOUT") code = "TIMEOUT";
  else if (errCode === "INTERNAL_SERVER_ERROR") code = "INTERNAL_SERVER_ERROR";

  const diagnostic = /^[A-Z0-9_]{1,64}$/.test(errCode) ? errCode : code;
  console.error(
    `[HRB Error] correlation_id=${correlationId} code=${code} diagnostic=${diagnostic}`,
  );

  return {
    userMessage: ARABIC_MESSAGES[code] ?? ARABIC_MESSAGES.DEFAULT,
    correlationId,
    code,
  };
}

// Express error middleware
export function hrbErrorMiddleware(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const correlationId = generateCorrelationId();
  const { userMessage, code } = sanitizeError(err, correlationId);

  const statusMap: Record<string, number> = {
    UNAUTHORIZED: 401,
    FORBIDDEN: 403,
    NOT_FOUND: 404,
    BAD_REQUEST: 400,
    DB_CONNECTION: 503,
    TIMEOUT: 504,
  };

  res.status(statusMap[code] ?? 500).json({
    ok: false,
    error: userMessage,
    correlation_id: correlationId,
    // لا SQL خام، لا stack trace، لا DATABASE_URL
  });
}
