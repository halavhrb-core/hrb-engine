// Profile labels are descriptive. No label conveys a permission or membership.
export const PROFESSIONS = {
  engineer: "مهندس",
  supervisor: "مشرف",
  advertiser: "معلن",
  consultant: "مستشار",
  other: "أخرى",
} as const;
export type Profession = keyof typeof PROFESSIONS;
export function isProfession(value: unknown): value is Profession {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(PROFESSIONS, value);
}

export const INDIVIDUAL_TERMS_VERSION = "madar-individual-2026-12-24-v1" as const;
export const INDIVIDUAL_TERMS_AR =
  "تبدأ تجربة مَدار الأعمال المجانية عند إنشاء حسابك الشخصي وتستمر 30 يومًا. لك مساحة خاصة دون اشتراط منشأة أو سجل تجاري. الصفة المهنية للتعريف بك فقط، ولا تمنحك حق الوصول إلى بيانات أي منشأة. لا نطلب وسيلة دفع أو حسابًا بنكيًا. يمكنك الإلغاء في أي وقت. لا تتجدد التجربة تلقائيًا ولا تُحصّل أي رسوم دون موافقتك على الترقية.";
