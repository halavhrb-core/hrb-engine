export const CUSTOMER_IDENTIFIER_KINDS = ["NATIONAL_ID", "UNIFIED_REGISTRATION", "COMMERCIAL_REGISTRATION"] as const;
export type CustomerIdentifierKind = (typeof CUSTOMER_IDENTIFIER_KINDS)[number];

export const ESTABLISHMENT_CAPABILITIES = [
  {
    id: "summary",
    title: "برمجة استرجاع ملخص المنشأة",
    state: "LOCAL_ONLY",
    label: "متاح من السجل المحلي بعد الإدخال اليدوي",
  },
  {
    id: "government",
    title: "الاتصال الحكومي الفعلي",
    state: "OFF",
    label: "غير مفعّل",
  },
  {
    id: "wathq",
    title: "التسجيل التلقائي للعملاء عبر واثق",
    state: "OFF",
    label: "غير مفعّل",
  },
  {
    id: "monitoring",
    title: "المراقبة والتنبيهات التلقائية",
    state: "LOCAL_ONLY",
    label: "تنبيهات محلية فقط، بلا ربط حكومي",
  },
] as const;

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

export function normalizeCustomerIdentifier(value: string): string {
  return value
    .trim()
    .replace(/[٠-٩]/g, digit => String(ARABIC_DIGITS.indexOf(digit)))
    .replace(/[۰-۹]/g, digit => String(PERSIAN_DIGITS.indexOf(digit)))
    .replace(/[\s-]/g, "");
}

export function classifyCustomerIdentifier(value: string): {
  kind: CustomerIdentifierKind;
  normalized: string;
} | null {
  const normalized = normalizeCustomerIdentifier(value);
  if (/^[12]\d{9}$/.test(normalized)) return { kind: "NATIONAL_ID", normalized };
  if (/^7\d{9}$/.test(normalized)) return { kind: "UNIFIED_REGISTRATION", normalized };
  if (/^\d{10}$/.test(normalized)) return { kind: "COMMERCIAL_REGISTRATION", normalized };
  return null;
}

export function normalizeActivityName(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export type EstablishmentActivity = {
  name: string;
  source: "DISCLOSURE" | "MANUAL";
  note: string | null;
};

export function planManualActivity(
  existing: readonly EstablishmentActivity[],
  name: string,
  note?: string | null,
): { ok: true; activity: EstablishmentActivity } | { ok: false; reason: "EMPTY" | "DUPLICATE" } {
  const normalized = normalizeActivityName(name);
  if (!normalized) return { ok: false, reason: "EMPTY" };
  if (existing.some(activity => normalizeActivityName(activity.name) === normalized)) {
    return { ok: false, reason: "DUPLICATE" };
  }
  const trimmedNote = note?.trim() ? note.trim() : null;
  return { ok: true, activity: { name: normalized, source: "MANUAL", note: trimmedNote } };
}

export type EstablishmentAlert = {
  code: "GOVERNMENT_LOOKUP_OFF" | "WATHQ_REGISTRATION_OFF" | "SUMMARY_MISSING" | "MANUAL_ACTIVITY_NOT_IN_DISCLOSURE";
  message: string;
};

export function establishmentAlerts(input: {
  hasSummary: boolean;
  activities: readonly EstablishmentActivity[];
}): EstablishmentAlert[] {
  const alerts: EstablishmentAlert[] = [
    { code: "GOVERNMENT_LOOKUP_OFF", message: "الاتصال الحكومي غير مفعّل، لذلك لا يُسحب ملخص المنشأة من الجهة." },
    { code: "WATHQ_REGISTRATION_OFF", message: "التسجيل التلقائي عبر واثق غير مفعّل." },
  ];
  if (!input.hasSummary) {
    alerts.push({ code: "SUMMARY_MISSING", message: "لا يوجد ملخص منشأة محفوظ لهذا الرقم داخل المؤسسة." });
  }
  const disclosed = new Set(
    input.activities.filter(activity => activity.source === "DISCLOSURE").map(activity => normalizeActivityName(activity.name)),
  );
  for (const activity of input.activities) {
    if (activity.source === "MANUAL" && !disclosed.has(normalizeActivityName(activity.name))) {
      alerts.push({
        code: "MANUAL_ACTIVITY_NOT_IN_DISCLOSURE",
        message: `نشاط يدوي غير وارد في الكشف: ${activity.name}`,
      });
    }
  }
  return alerts;
}
