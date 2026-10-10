import { z } from "zod";

const emailField = z.string().trim().max(320, "البريد الإلكتروني طويل جدًا").email("أدخل بريدًا إلكترونيًا صحيحًا");
const codeField = z.string().trim().regex(/^\d{6}$/, "أدخل الرمز المكوّن من 6 أرقام");

export const passwordLoginSchema = z.object({
  email: emailField,
  password: z.string().min(1, "أدخل كلمة المرور").max(4096, "كلمة المرور طويلة جدًا"),
});

export const otpStartSchema = z.object({ email: emailField });
export const otpVerifySchema = z.object({ email: emailField, code: codeField });

export const signupStartSchema = z.object({
  businessName: z.string().trim().min(2, "أدخل اسم المنشأة").max(256, "اسم المنشأة طويل جدًا"),
  ownerName: z.string().trim().min(2, "أدخل اسم المسؤول").max(120, "اسم المسؤول طويل جدًا"),
  email: emailField,
});

export const signupVerifySchema = signupStartSchema.extend({ code: codeField });

export const resetStartSchema = z.object({ email: emailField });
export const resetVerifySchema = z
  .object({
    email: emailField,
    code: codeField,
    newPassword: z.string().min(12, "استخدم 12 حرفًا على الأقل").max(4096, "كلمة المرور طويلة جدًا"),
    confirmPassword: z.string(),
  })
  .refine(value => value.newPassword === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "كلمتا المرور غير متطابقتين",
  });

export type FieldErrors = Record<string, string>;

export function zodFieldErrors(result: { error: z.ZodError }): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!errors[key]) errors[key] = issue.message;
  }
  return errors;
}

export function publicAuthError(code: unknown, status = 0): string {
  if (
    code === "TOO_MANY_ATTEMPTS" ||
    code === "ACCOUNT_LOCKED" ||
    code === "OTP_RATE_LIMITED" ||
    status === 429
  ) return "محاولات كثيرة. حاول مرة أخرى بعد قليل.";

  if (code === "INVALID_CREDENTIALS") return "البريد الإلكتروني أو كلمة المرور غير صحيحة.";
  if (code === "INVALID_OR_EXPIRED_CODE") return "الرمز غير صحيح أو انتهت صلاحيته.";
  if (code === "ACCOUNT_ALREADY_EXISTS" || code === "account_already_exists") {
    return "الحساب مسجل بالفعل. استخدم تسجيل الدخول.";
  }
  if (status >= 500 || code === "DATABASE_UNAVAILABLE") {
    return "تعذّر إكمال الطلب الآن. حاول مجددًا بعد قليل.";
  }
  return "لم تكتمل العملية. تحقق من البيانات وحاول مجددًا.";
}

export function safeEntryRedirect(value: unknown, origin: string, fallback = "/dashboard") {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return fallback;
  try {
    const url = new URL(value, origin);
    if (url.origin !== origin) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
