import type { ModuleCode } from "./enterprise-modules";

export const BUSINESS_ACTIVITY_IDS = [
  "SUPERMARKET_GROCERY",
  "SPARE_PARTS",
  "RESTAURANT_BUFFET",
  "WORKSHOP",
  "LOGISTICS",
  "GENERAL_TRADING",
  "SERVICES_OFFICE",
  "FACTORY",
  "FARM_AGRICULTURE",
  "MULTI_BRANCH_COMPANY",
] as const;

export type BusinessActivityId = (typeof BUSINESS_ACTIVITY_IDS)[number];

export type BusinessActivityDefinition = {
  id: BusinessActivityId;
  labelAr: string;
  descriptionAr: string;
  modules: readonly ModuleCode[];
};

export const BUSINESS_ACTIVITY_DEFINITIONS: Readonly<Record<BusinessActivityId, BusinessActivityDefinition>> = {
  SUPERMARKET_GROCERY: {
    id: "SUPERMARKET_GROCERY",
    labelAr: "سوبرماركت وبقالة",
    descriptionAr: "فروع ونقاط بيع ومخزون وصلاحية وموردون وتسوية مبيعات.",
    modules: ["retail", "inventory", "purchasing", "accounting", "locations", "reports", "alerts", "integrations"],
  },
  SPARE_PARTS: {
    id: "SPARE_PARTS",
    labelAr: "قطع غيار",
    descriptionAr: "أرقام OEM وبدائل وتوافق مركبات ومخزون وموردون وضمان.",
    modules: ["inventory", "purchasing", "maintenance", "logistics", "accounting", "locations", "reports", "alerts", "integrations"],
  },
  RESTAURANT_BUFFET: {
    id: "RESTAURANT_BUFFET",
    labelAr: "مطعم وبوفيه",
    descriptionAr: "نقاط بيع ووصفات ومخزون ومشتريات وفروع.",
    modules: ["retail", "inventory", "purchasing", "accounting", "locations", "reports", "alerts"],
  },
  WORKSHOP: {
    id: "WORKSHOP",
    labelAr: "ورشة",
    descriptionAr: "أوامر صيانة وقطع ومهام وفنيون ومركبات.",
    modules: ["maintenance", "inventory", "purchasing", "accounting", "logistics", "locations", "reports"],
  },
  LOGISTICS: {
    id: "LOGISTICS",
    labelAr: "لوجستيات",
    descriptionAr: "شحنات ورحلات وأساطيل وسائقون وتتبع وإثبات تسليم.",
    modules: ["logistics", "locations", "accounting", "integrations", "reports", "alerts"],
  },
  GENERAL_TRADING: {
    id: "GENERAL_TRADING",
    labelAr: "تجارة عامة",
    descriptionAr: "عملاء وموردون ومخزون ومشتريات ومحاسبة.",
    modules: ["crm", "purchasing", "inventory", "accounting", "reports", "alerts"],
  },
  SERVICES_OFFICE: {
    id: "SERVICES_OFFICE",
    labelAr: "مكتب خدمات",
    descriptionAr: "عملاء وملفات ووثائق وفواتير ومهام.",
    modules: ["office_services", "crm", "accounting", "documents", "reports"],
  },
  FACTORY: {
    id: "FACTORY",
    labelAr: "مصنع",
    descriptionAr: "إنتاج وجودة ومواد خام وصيانة ومخزون ومراقبة موقعية.",
    modules: ["manufacturing", "crm", "inventory", "purchasing", "accounting", "hr", "locations", "monitoring", "maintenance", "alerts", "integrations", "reports"],
  },
  FARM_AGRICULTURE: {
    id: "FARM_AGRICULTURE",
    labelAr: "مزرعة وزراعة",
    descriptionAr: "حقول ومحاصيل وإنتاج ومخزون وتخزين بارد.",
    modules: ["agriculture", "inventory", "purchasing", "accounting", "locations", "reports"],
  },
  MULTI_BRANCH_COMPANY: {
    id: "MULTI_BRANCH_COMPANY",
    labelAr: "شركة متعددة الفروع",
    descriptionAr: "فروع ومستودعات وصلاحيات ونقل مخزون ومقارنة أداء.",
    modules: ["locations", "inventory", "accounting", "hr", "reports", "alerts"],
  },
};

const CUSTOMER_BASE_MODULES: readonly ModuleCode[] = ["dashboard", "settings", "admin"];

export function isBusinessActivityId(value: unknown): value is BusinessActivityId {
  return typeof value === "string" && (BUSINESS_ACTIVITY_IDS as readonly string[]).includes(value);
}

export function businessActivityDefinition(id: BusinessActivityId): BusinessActivityDefinition {
  return BUSINESS_ACTIVITY_DEFINITIONS[id];
}

export function businessActivityLabelAr(id: BusinessActivityId | null | undefined): string {
  return id ? BUSINESS_ACTIVITY_DEFINITIONS[id].labelAr : "نشاط المؤسسة";
}

export function businessActivityPresentationModules(id: BusinessActivityId): readonly ModuleCode[] {
  return Array.from(new Set<ModuleCode>([
    ...CUSTOMER_BASE_MODULES,
    ...BUSINESS_ACTIVITY_DEFINITIONS[id].modules,
  ]));
}
