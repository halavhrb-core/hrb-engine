import type { LucideIcon } from "lucide-react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Boxes,
  Building2,
  Calculator,
  Factory,
  FileText,
  HardHat,
  LayoutDashboard,
  Package,
  Plug,
  Settings,
  Shield,
  Sprout,
  Store,
  Truck,
  Users,
} from "lucide-react";
import type { ModuleCode } from "@shared/enterprise-modules";

export interface NavigationItem {
  id: string;
  path: string;
  label: string;
  requiredModule: ModuleCode;
  requiredPermissions?: readonly string[];
  /** Tenant-local administration, such as users and roles. */
  adminOnly?: boolean;
  /** Global HRB control plane: requires server-issued platform-owner capability. */
  platformOwnerOnly?: boolean;
}

export interface NavigationGroup {
  id: string;
  label: string;
  icon: LucideIcon;
  items: readonly NavigationItem[];
}

export interface NavigationContext {
  activityTemplate?: string | null;
  enabledModules: readonly ModuleCode[];
  permissions: readonly string[];
  role?: string | null;
  isPlatformOwner?: boolean;
}

/**
 * Canonical navigation registry. It describes business capability, not page location.
 * Visibility is calculated later from tenant modules and user permissions.
 */
export const ENTERPRISE_NAVIGATION: readonly NavigationGroup[] = [
  {
    id: "command",
    label: "مركز القيادة",
    icon: LayoutDashboard,
    items: [
      { id: "dashboard", path: "/", label: "لوحة التحكم العامة", requiredModule: "dashboard", requiredPermissions: ["dashboard"] },
      { id: "workspace", path: "/workspace", label: "مساحة العمل الموحدة", requiredModule: "dashboard", requiredPermissions: ["dashboard"] },
      { id: "tenant-advisor", path: "/advisor", label: "مستشار المؤسسة", requiredModule: "dashboard", requiredPermissions: ["dashboard"] },
      { id: "smart-capture", path: "/smart-capture", label: "تصوير الموقع الذكي", requiredModule: "dashboard", requiredPermissions: ["dashboard"] },
      { id: "tasks", path: "/tasks", label: "مركز المهام", requiredModule: "dashboard", requiredPermissions: ["dashboard"] },
      { id: "automation-center", path: "/automation-center", label: "تشغيل أعمالي", requiredModule: "dashboard", requiredPermissions: ["dashboard"] },
      { id: "alerts", path: "/alerts", label: "التنبيهات", requiredModule: "alerts", requiredPermissions: ["alerts"] },
      { id: "support", path: "/support", label: "الدعم المباشر", requiredModule: "dashboard", requiredPermissions: ["dashboard"] },
    ],
  },
  {
    id: "business",
    label: "إدارة الأعمال",
    icon: Building2,
    items: [
      { id: "crm", path: "/crm", label: "العملاء وإدارة العلاقات", requiredModule: "crm", requiredPermissions: ["crm"] },
      { id: "quotations", path: "/crm/quotations", label: "العروض والأسعار", requiredModule: "crm", requiredPermissions: ["crm"] },
      { id: "inventory", path: "/inventory", label: "المخزون والأصناف", requiredModule: "inventory", requiredPermissions: ["inventory"] },
      { id: "spare-parts", path: "/inventory/spare-parts", label: "قطع الغيار", requiredModule: "inventory", requiredPermissions: ["inventory"] },
      { id: "inventory-sector", path: "/sectors/inventory", label: "إدارة المخزون المتقدمة", requiredModule: "inventory", requiredPermissions: ["inventory"] },
      { id: "purchasing", path: "/warehouse/purchase-orders", label: "المشتريات والموردون", requiredModule: "purchasing", requiredPermissions: ["warehouse"] },
    ],
  },
  {
    id: "growth",
    label: "النمو والسوق",
    icon: BarChart3,
    items: [
      { id: "ai-business-services", path: "/sectors/ai", label: "خدمات النمو الذكية", requiredModule: "ai_services", requiredPermissions: ["ai_services"] },
    ],
  },
  {
    id: "finance-resources",
    label: "المالية والموارد",
    icon: Calculator,
    items: [
      { id: "accounting", path: "/accounting", label: "المحاسبة والمالية", requiredModule: "accounting", requiredPermissions: ["accounting"] },
      { id: "accounting-sector", path: "/sectors/accounting", label: "المحاسبة التشغيلية المتقدمة", requiredModule: "accounting", requiredPermissions: ["accounting"] },
      { id: "audit-readiness", path: "/sectors/audit-readiness", label: "جاهزية التدقيق", requiredModule: "accounting", requiredPermissions: ["accounting"] },
      { id: "invoices", path: "/accounting/invoices", label: "الفواتير", requiredModule: "accounting", requiredPermissions: ["accounting"] },
      { id: "hr", path: "/hr", label: "الموارد البشرية", requiredModule: "hr", requiredPermissions: ["hr"] },
      { id: "employees", path: "/hr/employees", label: "الموظفون", requiredModule: "hr", requiredPermissions: ["hr"] },
      { id: "attendance", path: "/hr/attendance", label: "الحضور والغياب", requiredModule: "hr", requiredPermissions: ["hr"] },
      { id: "payroll", path: "/hr/payroll", label: "الرواتب", requiredModule: "hr", requiredPermissions: ["hr"] },
    ],
  },
  {
    id: "locations-assets",
    label: "المواقع والأصول",
    icon: Building2,
    items: [
      { id: "locations", path: "/locations", label: "لوحة المواقع", requiredModule: "locations", requiredPermissions: ["locations"] },
      { id: "branches", path: "/locations/branches", label: "الفروع", requiredModule: "locations", requiredPermissions: ["locations"] },
      { id: "warehouses", path: "/locations/warehouses", label: "المستودعات والمرافق", requiredModule: "locations", requiredPermissions: ["locations"] },
      { id: "fixed-assets", path: "/accounting/fixed-assets", label: "الأصول الثابتة", requiredModule: "locations", requiredPermissions: ["accounting"] },
    ],
  },
  {
    id: "sectors",
    label: "القطاعات التشغيلية المفعلة",
    icon: Factory,
    items: [
      { id: "manufacturing", path: "/sectors/manufacturing", label: "التصنيع والمصانع", requiredModule: "manufacturing", requiredPermissions: ["manufacturing"] },
      { id: "maintenance", path: "/sectors/maintenance", label: "الصيانة", requiredModule: "maintenance", requiredPermissions: ["maintenance"] },
      { id: "agriculture", path: "/sectors/agriculture", label: "الزراعة والمزارع", requiredModule: "agriculture", requiredPermissions: ["agriculture"] },
      { id: "construction", path: "/projects", label: "المقاولات والمشاريع", requiredModule: "construction", requiredPermissions: ["projects"] },
      { id: "retail", path: "/retail", label: "المتاجر ونقاط البيع", requiredModule: "retail", requiredPermissions: ["retail"] },
    ],
  },
  {
    id: "logistics",
    label: "الخدمات اللوجستية والأسطول",
    icon: Truck,
    items: [
      { id: "shipments", path: "/logistics/shipments", label: "الشحنات", requiredModule: "logistics", requiredPermissions: ["fleet"] },
      { id: "transport-requests", path: "/logistics/transport-requests", label: "طلبات النقل", requiredModule: "logistics", requiredPermissions: ["fleet"] },
      { id: "fleet", path: "/logistics/fleet", label: "الأسطول والمركبات", requiredModule: "logistics", requiredPermissions: ["fleet"] },
      { id: "drivers", path: "/logistics/drivers", label: "السائقون", requiredModule: "logistics", requiredPermissions: ["fleet"] },
      { id: "trips", path: "/logistics/trips", label: "الرحلات", requiredModule: "logistics", requiredPermissions: ["fleet"] },
      { id: "tracking", path: "/logistics/tracking", label: "التتبع", requiredModule: "logistics", requiredPermissions: ["tracking"] },
      { id: "incidents", path: "/logistics/incidents", label: "الحوادث", requiredModule: "logistics", requiredPermissions: ["fleet"] },
      { id: "expenses", path: "/logistics/expenses", label: "مصروفات التشغيل", requiredModule: "logistics", requiredPermissions: ["fleet"] },
      { id: "insurance", path: "/insurance", label: "التأمين الذكي 🛡️", requiredModule: "logistics", requiredPermissions: ["fleet"] },
      { id: "live", path: "/live", label: "العمليات الحيّة", requiredModule: "logistics", requiredPermissions: ["fleet"] },
      { id: "matching", path: "/sectors/matching", label: "محرك المطابقة والتعريفات", requiredModule: "logistics", requiredPermissions: ["fleet"] },
      { id: "linked-transactions", path: "/logistics/linked-transactions", label: "حركات قطع الغيار", requiredModule: "logistics", requiredPermissions: ["fleet"] },
      { id: "driver-app", path: "/m/driver", label: "تطبيق السائق", requiredModule: "logistics", requiredPermissions: ["fleet"] },
      { id: "client-app", path: "/m/client", label: "بوابة العميل", requiredModule: "logistics", requiredPermissions: ["fleet"] },
    ],
  },
  {
    id: "monitoring",
    label: "المراقبة وإنترنت الأشياء",
    icon: Activity,
    items: [
      { id: "monitoring-center", path: "/monitoring", label: "غرفة المراقبة", requiredModule: "monitoring", requiredPermissions: ["monitoring"] },
      { id: "sensors", path: "/monitoring/sensors", label: "الحساسات", requiredModule: "monitoring", requiredPermissions: ["monitoring"] },
      { id: "cameras", path: "/monitoring/cameras", label: "الأجهزة والكاميرات", requiredModule: "monitoring", requiredPermissions: ["monitoring"] },
    ],
  },
  {
    id: "governance",
    label: "الحوكمة والإدارة",
    icon: Shield,
    items: [
      { id: "documents", path: "/documents", label: "المستندات والموافقات", requiredModule: "documents", requiredPermissions: ["documents"] },
      { id: "analytics", path: "/analytics", label: "التحليلات", requiredModule: "analytics", requiredPermissions: ["analytics"] },
      { id: "reports", path: "/reports", label: "التقارير", requiredModule: "reports", requiredPermissions: ["reports"] },
      { id: "reports-center", path: "/reports/center", label: "مركز التقارير التنفيذي", requiredModule: "reports", requiredPermissions: ["reports"] },
      { id: "integrations", path: "/integrations", label: "التكاملات", requiredModule: "integrations", requiredPermissions: ["integrations"] },

      /* نطاق مالك المنصة فقط: أسماء وظيفية، بلا عرض للأدوات الداخلية. */
      { id: "platform-tenants", path: "/admin/tenants", label: "المؤسسات والمصانع", requiredModule: "admin", requiredPermissions: ["admin"], platformOwnerOnly: true },
      { id: "ai-providers", path: "/settings/ai-providers", label: "الذكاء الاصطناعي والمفاتيح", requiredModule: "settings", platformOwnerOnly: true },
      { id: "microsoft-oauth", path: "/settings/microsoft-oauth", label: "إعدادات دخول Microsoft", requiredModule: "settings", platformOwnerOnly: true },
      { id: "platform-owner", path: "/admin/platform", label: "إدارة المنصة", requiredModule: "admin", requiredPermissions: ["admin"], platformOwnerOnly: true },
      { id: "smart-capture-readiness", path: "/admin/smart-capture-readiness", label: "فحص المسح الذكي", requiredModule: "admin", requiredPermissions: ["admin"], platformOwnerOnly: true },
      { id: "modules", path: "/admin/modules", label: "القطاعات والحزم", requiredModule: "admin", requiredPermissions: ["admin"], platformOwnerOnly: true },
      { id: "subscription-control", path: "/admin/subscription-control", label: "الاشتراكات", requiredModule: "admin", requiredPermissions: ["admin"], platformOwnerOnly: true },
      { id: "command-center", path: "/admin/command-center", label: "متابعة تشغيل المنصة", requiredModule: "admin", requiredPermissions: ["admin"], platformOwnerOnly: true },
      { id: "root-command", path: "/command", label: "مركز القيادة السيادي", requiredModule: "admin", requiredPermissions: ["admin"], platformOwnerOnly: true },
      { id: "platform-monitor", path: "/admin/platform-monitor", label: "مراقبة المنصة", requiredModule: "admin", requiredPermissions: ["admin"], platformOwnerOnly: true },
      { id: "readiness-overview", path: "/admin/readiness-overview", label: "جاهزية المنصة", requiredModule: "admin", requiredPermissions: ["admin"], platformOwnerOnly: true },
      { id: "source-manager", path: "/admin/source-manager", label: "المصادر والإصدارات", requiredModule: "admin", requiredPermissions: ["admin"], platformOwnerOnly: true },
      { id: "platform-activity", path: "/admin/activity-log", label: "سجل نشاط المنصة", requiredModule: "admin", requiredPermissions: ["admin"], platformOwnerOnly: true },

      /* إدارة المؤسسة المستأجرة فقط. */
      { id: "users", path: "/admin/users", label: "المستخدمون", requiredModule: "admin", requiredPermissions: ["admin"], adminOnly: true },
      { id: "roles", path: "/admin/roles", label: "الأدوار والصلاحيات", requiredModule: "admin", requiredPermissions: ["admin"], adminOnly: true },
      { id: "audit", path: "/admin/audit-log", label: "سجل التدقيق", requiredModule: "admin", requiredPermissions: ["admin"], adminOnly: true },
      { id: "settings", path: "/settings", label: "الإعدادات", requiredModule: "settings", requiredPermissions: ["settings"] },
      { id: "activity-log", path: "/settings/activity-log", label: "سجل النشاط", requiredModule: "settings", requiredPermissions: ["settings"] },
    ],
  },
] as const;

function canUsePermission(item: NavigationItem, permissions: ReadonlySet<string>, isAdmin: boolean): boolean {
  if (isAdmin || permissions.has("*")) return true;
  if (!item.requiredPermissions?.length) return true;
  return item.requiredPermissions.some(permission => permissions.has(permission));
}

const ACTIVITY_PRESENTATION_MODULES: Readonly<Record<string, ReadonlySet<ModuleCode>>> = {
  SUPERMARKET_GROCERY: new Set(["dashboard", "retail", "inventory", "purchasing", "accounting", "locations", "reports", "alerts", "integrations", "settings", "admin"]),
  SPARE_PARTS: new Set(["dashboard", "inventory", "purchasing", "maintenance", "logistics", "accounting", "locations", "reports", "alerts", "integrations", "settings", "admin"]),
  RESTAURANT_BUFFET: new Set(["dashboard", "retail", "inventory", "purchasing", "accounting", "locations", "reports", "alerts", "settings", "admin"]),
  WORKSHOP: new Set(["dashboard", "maintenance", "inventory", "purchasing", "accounting", "logistics", "locations", "reports", "settings", "admin"]),
  LOGISTICS: new Set(["dashboard", "logistics", "locations", "accounting", "integrations", "reports", "alerts", "settings", "admin"]),
  GENERAL_TRADING: new Set(["dashboard", "crm", "purchasing", "inventory", "accounting", "reports", "alerts", "settings", "admin"]),
  SERVICES_OFFICE: new Set(["dashboard", "office_services", "crm", "accounting", "documents", "reports", "settings", "admin"]),
  FACTORY: new Set(["dashboard", "manufacturing", "crm", "inventory", "purchasing", "accounting", "hr", "locations", "monitoring", "maintenance", "alerts", "integrations", "reports", "settings", "admin"]),
  FARM_AGRICULTURE: new Set(["dashboard", "agriculture", "inventory", "purchasing", "accounting", "locations", "reports", "settings", "admin"]),
  MULTI_BRANCH_COMPANY: new Set(["dashboard", "locations", "inventory", "accounting", "hr", "reports", "alerts", "settings", "admin"]),
};

const NON_OPERATIONAL_CUSTOMER_IDS = new Set([
  "tracking",   // GPS page is an EmptyState until a real provider + live data engine exists.
  "insurance",  // UI is intentionally non-operational until insurer integration is verified.
  "live",       // legacy page synthesizes a system-status event and must not be sold as live service.
]);

const FACTORY_OPERATION_IDS = new Set(["dashboard", "workspace", "tenant-advisor", "smart-capture", "tasks", "automation-center", "alerts", "crm", "inventory", "purchasing", "accounting", "invoices", "hr", "employees", "attendance", "locations", "branches", "warehouses", "manufacturing", "maintenance", "monitoring-center", "cameras", "documents", "reports", "reports-center", "integrations", "settings", "users", "roles", "audit", "activity-log"]);

export function buildEnterpriseNavigation(context: NavigationContext): NavigationGroup[] {
  const enabledModules = new Set<ModuleCode>(context.enabledModules);
  const permissions = new Set(context.permissions);
  const isAdmin = context.role === "admin";
  const isPlatformOwner = context.isPlatformOwner === true;

  return ENTERPRISE_NAVIGATION.map(group => ({
    ...group,
    items: group.items.filter(item => {
      if (!enabledModules.has(item.requiredModule)) return false;
      // Keep unfinished/connector-only screens in the codebase, but never advertise
      // them to tenant customers as completed HRB services.
      if (!isPlatformOwner && NON_OPERATIONAL_CUSTOMER_IDS.has(item.id)) return false;
      if (!isPlatformOwner && context.activityTemplate && ["spare-parts", "linked-transactions"].includes(item.id) && !["SPARE_PARTS", "WORKSHOP"].includes(context.activityTemplate)) return false;

      // Customer presentation is activity-scoped. This only hides unrelated UI;
      // backend modules, connectors and routes remain intact and authoritative.
      const activityModules = context.activityTemplate
        ? ACTIVITY_PRESENTATION_MODULES[context.activityTemplate]
        : undefined;
      if (!isPlatformOwner && activityModules && !activityModules.has(item.requiredModule)) return false;

      // Factory remains additionally constrained to verified operational routes.
      if (!isPlatformOwner && context.activityTemplate === "FACTORY" && !FACTORY_OPERATION_IDS.has(item.id)) return false;

      // Global owners and tenant users have separate shells. A platform owner
      // sees only control-plane destinations and never inherits a customer's
      // operational menu merely because the owner role carries broad permissions.
      if (isPlatformOwner) {
        if (!item.platformOwnerOnly) return false;
      } else if (item.platformOwnerOnly) {
        return false;
      }

      if (item.adminOnly && !isAdmin && !permissions.has("*")) return false;
      return canUsePermission(item, permissions, isAdmin);
    }),
  })).filter(group => group.items.length > 0);
}

export function findNavigationTitle(groups: readonly NavigationGroup[], pathname: string): string {
  const items = groups.flatMap(group => group.items);
  const exact = items.find(item => item.path === pathname);
  if (exact) return exact.label;

  const nested = items
    .filter(item => item.path !== "/" && pathname.startsWith(`${item.path}/`))
    .sort((a, b) => b.path.length - a.path.length)[0];

  return nested?.label ?? "HRB ENGINE";
}

export const NAVIGATION_ICON_REFERENCES = {
  command: LayoutDashboard,
  business: Users,
  inventory: Boxes,
  logistics: Package,
  alerts: AlertTriangle,
  analytics: BarChart3,
  integrations: Plug,
  settings: Settings,
  documents: FileText,
  manufacturing: Factory,
  agriculture: Sprout,
  construction: HardHat,
  retail: Store,
} as const;