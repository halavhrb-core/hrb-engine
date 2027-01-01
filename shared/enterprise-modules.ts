export const MODULE_CODES = [
  "dashboard",
  "crm",
  "purchasing",
  "inventory",
  "accounting",
  "hr",
  "documents",
  "locations",
  "analytics",
  "ai_services",
  "alerts",
  "integrations",
  "reports",
  "settings",
  "admin",
  "logistics",
  "monitoring",
  "manufacturing",
  "agriculture",
  "construction",
  "retail",
  "maintenance",
  "office_services",
  "subscriptions_vault",
] as const;

export type ModuleCode = (typeof MODULE_CODES)[number];
export type ModuleKind = "core" | "sector" | "service";

export interface EnterpriseModuleDefinition {
  id: ModuleCode;
  labelAr: string;
  labelEn: string;
  descriptionAr: string;
  kind: ModuleKind;
}

export const ENTERPRISE_MODULE_CATALOG: readonly EnterpriseModuleDefinition[] = [
  { id: "dashboard", labelAr: "مركز القيادة", labelEn: "Command Center", descriptionAr: "لوحة المؤشرات والتنبيهات العامة", kind: "core" },
  { id: "crm", labelAr: "العملاء والمبيعات", labelEn: "CRM & Sales", descriptionAr: "إدارة العملاء والعروض والعقود", kind: "core" },
  { id: "purchasing", labelAr: "المشتريات والموردون", labelEn: "Purchasing", descriptionAr: "طلبات الشراء وسلسلة التوريد", kind: "core" },
  { id: "inventory", labelAr: "المخزون", labelEn: "Inventory", descriptionAr: "الأصناف والحركات والجرد", kind: "core" },
  { id: "accounting", labelAr: "المحاسبة والمالية", labelEn: "Accounting", descriptionAr: "الحسابات والفواتير والتقارير المالية", kind: "core" },
  { id: "hr", labelAr: "الموارد البشرية", labelEn: "Human Resources", descriptionAr: "الموظفون والحضور والرواتب", kind: "core" },
  { id: "documents", labelAr: "المستندات والموافقات", labelEn: "Documents", descriptionAr: "الأرشفة والموافقات والبحث", kind: "core" },
  { id: "locations", labelAr: "المواقع والأصول", labelEn: "Locations & Assets", descriptionAr: "الفروع والمستودعات والمرافق والأصول", kind: "core" },
  { id: "analytics", labelAr: "التحليلات", labelEn: "Analytics", descriptionAr: "المؤشرات والتحليلات الإدارية", kind: "core" },
  { id: "ai_services", labelAr: "خدمات النمو الذكية", labelEn: "AI Business Services", descriptionAr: "خدمات عملية للدراسة والنمو والتسويق والمحتوى والتطوير عبر أزرار محكومة دون دردشة", kind: "service" },
  { id: "alerts", labelAr: "التنبيهات", labelEn: "Alerts", descriptionAr: "مركز التنبيهات التشغيلية", kind: "core" },
  { id: "integrations", labelAr: "التكاملات", labelEn: "Integrations", descriptionAr: "إدارة موصلات الخدمات الخارجية", kind: "core" },
  { id: "reports", labelAr: "التقارير", labelEn: "Reports", descriptionAr: "التقارير الموحدة والقابلة للتصدير", kind: "core" },
  { id: "settings", labelAr: "الإعدادات", labelEn: "Settings", descriptionAr: "إعدادات المؤسسة والمنصة", kind: "core" },
  { id: "admin", labelAr: "الحوكمة والإدارة", labelEn: "Administration", descriptionAr: "المستخدمون والأدوار وسجل التدقيق", kind: "core" },
  { id: "logistics", labelAr: "النقل والتوصيل", labelEn: "Transport & Delivery", descriptionAr: "الشحنات والرحلات والمركبات والتتبع", kind: "service" },
  { id: "monitoring", labelAr: "المراقبة وإنترنت الأشياء", labelEn: "Monitoring & IoT", descriptionAr: "الحساسات والكاميرات والمراقبة", kind: "service" },
  { id: "manufacturing", labelAr: "الإنتاج", labelEn: "Production", descriptionAr: "عمليات الإنتاج والجودة والمواد", kind: "sector" },
  { id: "agriculture", labelAr: "الإنتاج الميداني", labelEn: "Field Production", descriptionAr: "الإنتاج والمخزون وسلسلة التبريد الميدانية", kind: "sector" },
  { id: "construction", labelAr: "المشاريع", labelEn: "Projects", descriptionAr: "العقود والمشاريع والمستخلصات والموارد", kind: "sector" },
  { id: "retail", labelAr: "المبيعات ونقاط البيع", labelEn: "Sales & POS", descriptionAr: "المبيعات والمنتجات ونقاط البيع", kind: "sector" },
  { id: "maintenance", labelAr: "الصيانة والخدمة", labelEn: "Maintenance", descriptionAr: "أوامر الصيانة والخدمة الميدانية", kind: "sector" },
  { id: "office_services", labelAr: "الخدمات والمعاملات", labelEn: "Services & Transactions", descriptionAr: "إدارة المعاملات والخدمات والمستندات", kind: "sector" },
  { id: "subscriptions_vault", labelAr: "خزينة الاشتراكات", labelEn: "Subscriptions Vault", descriptionAr: "قراءة التزامات الاشتراك والفحص الحي دون تنفيذ دفع", kind: "service" },
] as const;

export const CORE_MODULES: readonly ModuleCode[] = MODULE_CODES.filter(code =>
  ENTERPRISE_MODULE_CATALOG.some(module => module.id === code && module.kind === "core"),
);

/** Legacy names persisted by early migrations before the catalog was finalized. */
const LEGACY_MODULE_ALIASES: Readonly<Record<string, ModuleCode>> = {
  projects: "construction",
  project: "construction",
  integration: "integrations",
  spare_parts: "inventory",
  warehouse: "inventory",
  fleet: "logistics",
};

export function isModuleCode(value: unknown): value is ModuleCode {
  return typeof value === "string" && (MODULE_CODES as readonly string[]).includes(value);
}

function normalizeModuleCode(value: unknown): ModuleCode | null {
  if (isModuleCode(value)) return value;
  if (typeof value !== "string") return null;
  return LEGACY_MODULE_ALIASES[value.trim().toLowerCase()] ?? null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? parsed as Record<string, unknown>
        : null;
    } catch {
      return null;
    }
  }
  return null;
}

function configuredModules(settings: unknown): unknown[] | null {
  const root = asRecord(settings);
  if (!root) return null;
  const enterprise = asRecord(root.enterprise);
  const candidate = enterprise?.enabledModules ?? root.enabledModules ?? root.modules;
  return Array.isArray(candidate) ? candidate : null;
}

export function normalizeEnabledModules(values: readonly unknown[]): ModuleCode[] {
  const selected = new Set<ModuleCode>(CORE_MODULES);
  values.forEach(value => {
    const normalized = normalizeModuleCode(value);
    if (normalized) selected.add(normalized);
  });
  return MODULE_CODES.filter(code => selected.has(code));
}

/**
 * Tenant packages are explicit. A prospect/customer name must never grant sector or
 * service modules merely because its code is recognised. When a provisioned tenant
 * has no package configuration yet, only the core ERP modules are returned.
 */
export function resolveEnabledModules(settings: unknown, _tenantCode?: string | null): ModuleCode[] {
  const explicit = configuredModules(settings);
  return normalizeEnabledModules(explicit ?? []);
}

export function isModuleEnabled(enabledModules: readonly ModuleCode[], module: ModuleCode): boolean {
  return enabledModules.includes(module);
}
