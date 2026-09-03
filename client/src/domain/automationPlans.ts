export type PortalRole = "platform_owner" | "platform_employee" | "tenant_owner" | "tenant_employee" | "tenant_customer";

export type AutomationPlan = {
  code: "starter" | "growth" | "scale";
  name: string;
  monthlyActions: number;
  dailySafetyLimit: number;
  seats: number;
  included: string[];
  excluded: string[];
};

export const automationPlans: AutomationPlan[] = [
  {
    code: "starter",
    name: "الأساسية",
    monthlyActions: 1000,
    dailySafetyLimit: 50,
    seats: 5,
    included: ["الفواتير والتنبيهات", "المهام الروتينية", "تقارير التشغيل", "تشغيل بزر واحد"],
    excluded: ["التدفقات المخصصة المتقدمة", "تكاملات الجهات المنظمة", "الأتمتة غير المحدودة"],
  },
  {
    code: "growth",
    name: "النمو",
    monthlyActions: 5000,
    dailySafetyLimit: 250,
    seats: 20,
    included: ["كل خدمات الأساسية", "مسارات موافقات متعددة", "جدولة متقدمة", "قوالب حسب القطاع"],
    excluded: ["التنفيذ غير المحدود", "التكاملات المنظمة قبل الاعتماد"],
  },
  {
    code: "scale",
    name: "التوسع",
    monthlyActions: 20000,
    dailySafetyLimit: 1000,
    seats: 100,
    included: ["كل خدمات النمو", "أولوية التنفيذ", "سياسات فروع متعددة", "تحليلات استهلاك متقدمة"],
    excluded: ["أي تكامل حكومي أو مالي غير معتمد"],
  },
];

export type QuotaSnapshot = {
  monthlyLimit: number;
  monthlyUsed: number;
  dailyLimit: number;
  dailyUsed: number;
  reserved: number;
};

export function availableActions(q: QuotaSnapshot) {
  return Math.max(0, Math.min(q.monthlyLimit - q.monthlyUsed - q.reserved, q.dailyLimit - q.dailyUsed));
}

export function quotaPercent(q: QuotaSnapshot) {
  if (q.monthlyLimit <= 0) return 100;
  return Math.min(100, Math.round(((q.monthlyUsed + q.reserved) / q.monthlyLimit) * 100));
}

export function canReserveAction(q: QuotaSnapshot, cost = 1) {
  if (!Number.isInteger(cost) || cost < 1) return false;
  return availableActions(q) >= cost;
}

export const roleExperience: Record<PortalRole, { title: string; home: string; capabilities: string[] }> = {
  platform_owner: { title: "مالك المنصة", home: "مركز التحكم السيادي", capabilities: ["الباقات والحصص", "المستأجرون", "المراقبة والتدقيق"] },
  platform_employee: { title: "موظف المنصة", home: "مركز خدمة المشتركين", capabilities: ["الدعم", "التفعيل حسب الصلاحية", "متابعة الأعطال"] },
  tenant_owner: { title: "التاجر المشترك", home: "إدارة أعمالي", capabilities: ["تشغيل الأتمتة", "الموظفون", "الاستهلاك والفواتير"] },
  tenant_employee: { title: "موظف التاجر", home: "مهامي اليوم", capabilities: ["المهام المسندة", "العملاء المصرحون", "تشغيل القوالب المسموحة"] },
  tenant_customer: { title: "عميل المستأجر", home: "طلباتي وخدماتي", capabilities: ["طلب خدمة", "رفع المستندات", "متابعة الحالة"] },
};
