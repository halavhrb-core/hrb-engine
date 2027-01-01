import { TRPCError } from "@trpc/server";

const SENSITIVE_PATTERNS: Array<{ label: string; pattern: RegExp }> = [
  { label: "رقم هوية أو إقامة", pattern: /\b[12]\d{9}\b/ },
  { label: "رقم جوال سعودي", pattern: /(?:\+?966|00966|0)?5\d{8}\b/ },
  {
    label: "بريد إلكتروني",
    pattern: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i,
  },
  {
    label: "إحداثيات موقع دقيقة",
    pattern: /\b-?\d{1,2}\.\d{4,}\s*[,،]\s*-?\d{1,3}\.\d{4,}\b/,
  },
  { label: "بطاقة دفع", pattern: /\b(?:\d[ -]*?){13,19}\b/ },
];

export function detectSensitiveData(text: string): string[] {
  const findings = new Set<string>();
  for (const item of SENSITIVE_PATTERNS) {
    item.pattern.lastIndex = 0;
    if (item.pattern.test(text)) findings.add(item.label);
  }
  return Array.from(findings);
}

export function assertExternalTextAllowed(
  text: string,
  consent: boolean
): void {
  if (process.env.HRB_AI_EXTERNAL_PROCESSING_ENABLED !== "true") {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message:
        "بوابة معالجة النصوص الخارجية مغلقة حتى اعتماد الخصوصية والتكامل الإنتاجي",
    });
  }
  assertScreenedText(text, consent);
}

// Only the authenticated owner chat may opt in independently of tenant AI.
// A global explicit kill switch still takes precedence.
export function ownerChatOptedIn(): boolean {
  return (
    process.env.HRB_OWNER_CHAT_EXTERNAL_PROCESSING_ENABLED === "true" &&
    (process.env.HRB_AI_EXTERNAL_PROCESSING_ENABLED === undefined ||
      process.env.HRB_AI_EXTERNAL_PROCESSING_ENABLED === "true")
  );
}

export function assertOwnerChatTextAllowed(
  text: string,
  consent: boolean
): void {
  if (!ownerChatOptedIn()) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "محادثة المالك الخارجية مغلقة",
    });
  }
  if (
    /(?:\d[\s-]?){9,}|(?:password|كلمة (?:المرور|السر)|رمز التحقق|otp|api[_ -]?key|token|client[_ -]?secret)\s*[:=]\s*\S+|-----BEGIN [A-Z ]*PRIVATE KEY-----|Bearer\s+\S+|(?:sk-|ghp_|AIza)[\w-]{15,}/i.test(
      text.replace(/[٠-٩۰-۹]/g, "0")
    )
  ) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "أزل الأرقام والرموز الحساسة من المحادثة.",
    });
  }
  assertScreenedText(text, consent);
}

function assertScreenedText(text: string, consent: boolean): void {
  if (!consent) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "يلزم إقرار صريح قبل إرسال نص من المنصة إلى مزود خارجي",
    });
  }

  const findings = detectSensitiveData(text);
  if (findings.length > 0) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `أزل البيانات الشخصية أو الحساسة قبل الإرسال: ${findings.join("، ")}`,
    });
  }
}

export function assertRecordingConsent(consent: boolean): void {
  if (!consent) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "يلزم إقرار المستخدم قبل بدء تسجيل الصوت وحفظه",
    });
  }
}

export function assertVoiceExternalProcessingAllowed(consent: boolean): void {
  if (process.env.HRB_VOICE_EXTERNAL_PROCESSING_ENABLED !== "true") {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "بوابة تحويل الصوت الخارجية مغلقة حتى اكتمال اعتماد الخصوصية",
    });
  }
  if (!consent) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "يلزم إقرار صريح قبل إرسال التسجيل إلى خدمة تحويل صوت خارجية",
    });
  }
}

export function assertHrbOwnedStorageConfigured(): void {
  const bucket = process.env.HRB_S3_BUCKET?.trim();
  const region = process.env.HRB_S3_REGION?.trim();
  const accessKey = process.env.HRB_S3_ACCESS_KEY_ID?.trim();
  const secretKey = process.env.HRB_S3_SECRET_ACCESS_KEY?.trim();
  const endpoint = process.env.HRB_S3_ENDPOINT?.trim();

  if (!bucket || !region || !accessKey || !secretKey) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "تخزين HRB الآمن غير مهيأ",
    });
  }

  if (endpoint) {
    const url = new URL(endpoint);
    const hostname = url.hostname.toLowerCase();
    if (hostname.includes("manus") || hostname.includes("forge")) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "يمنع استخدام تخزين Manus أو Forge لبيانات العملاء",
      });
    }
    if (process.env.NODE_ENV === "production" && url.protocol !== "https:") {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "يجب أن يستخدم تخزين HRB اتصال HTTPS في الإنتاج",
      });
    }
  }
}
