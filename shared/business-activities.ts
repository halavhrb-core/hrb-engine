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
  primaryPath: string;
  primaryActionLabelAr: string;
  smartCaptureRelevant: boolean;
  navigationItemIds: readonly string[];
  dashboardActionPaths: readonly string[];
};

const COMMON_CUSTOMER_NAVIGATION_IDS = [
  "dashboard",
  "tenant-advisor",
  "tasks",
  "automation-center",
  "support",
  "alerts",
  "reports",
  "integrations",
  "settings",
  "users",
  "roles",
  "audit",
  "activity-log",
] as const;

function customerNavigation(...activityItems: string[]): readonly string[] {
  return Array.from(new Set<string>([
    ...COMMON_CUSTOMER_NAVIGATION_IDS,
    ...activityItems,
  ]));
}

const COMMON_CUSTOMER_ACTION_PATHS = [
  "/advisor",
  "/tasks",
  "/automation-center",
  "/admin/users",
  "/setup/template",
] as const;

function customerActions(...activityPaths: string[]): readonly string[] {
  return Array.from(new Set<string>([
    ...COMMON_CUSTOMER_ACTION_PATHS,
    ...activityPaths,
  ]));
}

export const BUSINESS_ACTIVITY_DEFINITIONS: Readonly<Record<BusinessActivityId, BusinessActivityDefinition>> = {
  SUPERMARKET_GROCERY: {
    id: "SUPERMARKET_GROCERY",
    labelAr: "سوبرماركت وبقالة",
    descriptionAr: "فروع ونقاط بيع ومخزون وصلاحية وموردون وتسوية مبيعات.",
    modules: ["retail", "inventory", "purchasing", "accounting", "locations", "reports", "alerts", "integrations"],
    primaryPath: "/retail",
    primaryActionLabelAr: "فتح تشغيل النشاط",
    smartCaptureRelevant: true,
    navigationItemIds: customerNavigation("smart-capture", "retail", "inventory", "purchasing", "accounting", "invoices", "locations", "branches", "warehouses"),
    dashboardActionPaths: customerActions("/retail/pos", "/inventory/items", "/inventory/count", "/warehouse/purchase-orders", "/locations/warehouses", "/accounting/invoices", "/accounting/payables", "/accounting/receivables", "/reports", "/integrations"),
  },
  SPARE_PARTS: {
    id: "SPARE_PARTS",
    labelAr: "قطع غيار",
    descriptionAr: "أرقام OEM وبدائل وتوافق مركبات ومخزون وموردون وضمان.",
    modules: ["inventory", "purchasing", "maintenance", "logistics", "accounting", "locations", "reports", "alerts", "integrations"],
    primaryPath: "/inventory/spare-parts",
    primaryActionLabelAr: "فتح المخزون",
    smartCaptureRelevant: false,
    navigationItemIds: customerNavigation("inventory", "spare-parts", "purchasing", "maintenance", "linked-transactions", "accounting", "invoices", "locations", "branches", "warehouses"),
    dashboardActionPaths: customerActions("/inventory/spare-parts", "/sectors/maintenance", "/inventory/items", "/inventory/count", "/warehouse/purchase-orders", "/locations/warehouses", "/accounting/invoices", "/accounting/payables", "/accounting/receivables", "/reports", "/integrations"),
  },
  RESTAURANT_BUFFET: {
    id: "RESTAURANT_BUFFET",
    labelAr: "مطعم وبوفيه",
    descriptionAr: "نقاط بيع ووصفات ومخزون ومشتريات وفروع.",
    modules: ["retail", "inventory", "purchasing", "accounting", "locations", "reports", "alerts"],
    primaryPath: "/retail",
    primaryActionLabelAr: "فتح تشغيل النشاط",
    smartCaptureRelevant: true,
    navigationItemIds: customerNavigation("smart-capture", "retail", "inventory", "purchasing", "accounting", "invoices", "locations", "branches", "warehouses"),
    dashboardActionPaths: customerActions("/retail/pos", "/inventory/items", "/inventory/count", "/warehouse/purchase-orders", "/locations/warehouses", "/accounting/invoices", "/accounting/payables", "/accounting/receivables", "/reports"),
  },
  WORKSHOP: {
    id: "WORKSHOP",
    labelAr: "ورشة",
    descriptionAr: "أوامر صيانة وقطع ومهام وفنيون ومركبات.",
    modules: ["maintenance", "inventory", "purchasing", "accounting", "logistics", "locations", "reports"],
    primaryPath: "/sectors/maintenance",
    primaryActionLabelAr: "فتح الصيانة",
    smartCaptureRelevant: true,
    navigationItemIds: customerNavigation("smart-capture", "maintenance", "inventory", "spare-parts", "purchasing", "accounting", "invoices", "locations", "branches", "warehouses"),
    dashboardActionPaths: customerActions("/sectors/maintenance", "/inventory/spare-parts", "/inventory/items", "/inventory/count", "/warehouse/purchase-orders", "/locations/warehouses", "/accounting/invoices", "/accounting/payables", "/accounting/receivables", "/reports"),
  },
  LOGISTICS: {
    id: "LOGISTICS",
    labelAr: "لوجستيات",
    descriptionAr: "شحنات ورحلات وأساطيل وسائقون وتتبع وإثبات تسليم.",
    modules: ["logistics", "locations", "accounting", "integrations", "reports", "alerts"],
    primaryPath: "/logistics/shipments",
    primaryActionLabelAr: "فتح التشغيل اللوجستي",
    smartCaptureRelevant: false,
    navigationItemIds: customerNavigation("shipments", "transport-requests", "fleet", "drivers", "trips", "incidents", "expenses", "matching", "driver-app", "client-app", "accounting", "invoices", "locations", "branches"),
    dashboardActionPaths: customerActions("/logistics/shipments", "/accounting/invoices", "/accounting/payables", "/accounting/receivables", "/reports", "/integrations"),
  },
  GENERAL_TRADING: {
    id: "GENERAL_TRADING",
    labelAr: "تجارة عامة",
    descriptionAr: "عملاء وموردون ومخزون ومشتريات ومحاسبة.",
    modules: ["crm", "purchasing", "inventory", "accounting", "reports", "alerts"],
    primaryPath: "/crm",
    primaryActionLabelAr: "فتح أعمال العملاء",
    smartCaptureRelevant: false,
    navigationItemIds: customerNavigation("crm", "quotations", "inventory", "purchasing", "accounting", "invoices"),
    dashboardActionPaths: customerActions("/crm", "/inventory/items", "/inventory/count", "/warehouse/purchase-orders", "/accounting/invoices", "/accounting/payables", "/accounting/receivables", "/reports"),
  },
  SERVICES_OFFICE: {
    id: "SERVICES_OFFICE",
    labelAr: "مكتب خدمات",
    descriptionAr: "عملاء وملفات ووثائق وفواتير ومهام.",
    modules: ["office_services", "crm", "accounting", "documents", "reports"],
    primaryPath: "/crm",
    primaryActionLabelAr: "فتح أعمال العملاء",
    smartCaptureRelevant: false,
    navigationItemIds: customerNavigation("crm", "quotations", "accounting", "invoices", "documents"),
    dashboardActionPaths: customerActions("/crm", "/accounting/invoices", "/accounting/payables", "/accounting/receivables", "/reports"),
  },
  FACTORY: {
    id: "FACTORY",
    labelAr: "مصنع",
    descriptionAr: "إنتاج وجودة ومواد خام وصيانة ومخزون ومراقبة موقعية.",
    modules: ["manufacturing", "crm", "inventory", "purchasing", "accounting", "hr", "documents", "locations", "monitoring", "maintenance", "alerts", "integrations", "reports"],
    primaryPath: "/sectors/manufacturing",
    primaryActionLabelAr: "فتح الإنتاج",
    smartCaptureRelevant: true,
    navigationItemIds: customerNavigation("smart-capture", "crm", "inventory", "purchasing", "accounting", "invoices", "hr", "employees", "attendance", "documents", "locations", "branches", "warehouses", "manufacturing", "maintenance", "monitoring-center", "cameras"),
    dashboardActionPaths: customerActions("/sectors/manufacturing", "/crm", "/inventory/items", "/inventory/count", "/warehouse/purchase-orders", "/locations/warehouses", "/accounting/invoices", "/accounting/payables", "/accounting/receivables", "/reports", "/hr/employees", "/integrations"),
  },
  FARM_AGRICULTURE: {
    id: "FARM_AGRICULTURE",
    labelAr: "مزرعة وزراعة",
    descriptionAr: "حقول ومحاصيل وإنتاج ومخزون وتخزين بارد.",
    modules: ["agriculture", "inventory", "purchasing", "accounting", "locations", "reports"],
    primaryPath: "/sectors/agriculture",
    primaryActionLabelAr: "فتح تشغيل الزراعة",
    smartCaptureRelevant: true,
    navigationItemIds: customerNavigation("smart-capture", "agriculture", "inventory", "purchasing", "accounting", "invoices", "locations", "branches", "warehouses"),
    dashboardActionPaths: customerActions("/sectors/agriculture", "/inventory/items", "/inventory/count", "/warehouse/purchase-orders", "/locations/warehouses", "/accounting/invoices", "/accounting/payables", "/accounting/receivables", "/reports"),
  },
  MULTI_BRANCH_COMPANY: {
    id: "MULTI_BRANCH_COMPANY",
    labelAr: "شركة متعددة الفروع",
    descriptionAr: "فروع ومستودعات وصلاحيات ونقل مخزون ومقارنة أداء.",
    modules: ["locations", "inventory", "accounting", "hr", "reports", "alerts"],
    primaryPath: "/locations",
    primaryActionLabelAr: "فتح إدارة الفروع",
    smartCaptureRelevant: true,
    navigationItemIds: customerNavigation("smart-capture", "locations", "branches", "warehouses", "inventory", "accounting", "invoices", "hr", "employees", "attendance"),
    dashboardActionPaths: customerActions("/locations", "/inventory/items", "/inventory/count", "/locations/warehouses", "/accounting/invoices", "/accounting/payables", "/accounting/receivables", "/reports", "/hr/employees"),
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

export function businessActivityNavigationItemIds(id: BusinessActivityId): readonly string[] {
  return BUSINESS_ACTIVITY_DEFINITIONS[id].navigationItemIds;
}

export function businessActivityDashboardActionPaths(id: BusinessActivityId): readonly string[] {
  return BUSINESS_ACTIVITY_DEFINITIONS[id].dashboardActionPaths;
}

export function businessActivityPrimaryEntry(id: BusinessActivityId): { path: string; label: string } {
  const activity = BUSINESS_ACTIVITY_DEFINITIONS[id];
  return { path: activity.primaryPath, label: activity.primaryActionLabelAr };
}

export function businessActivityUsesSmartCapture(id: BusinessActivityId): boolean {
  return BUSINESS_ACTIVITY_DEFINITIONS[id].smartCaptureRelevant;
}
