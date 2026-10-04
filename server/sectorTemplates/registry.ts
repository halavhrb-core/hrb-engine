import { MODULE_CODES, normalizeEnabledModules, type ModuleCode } from "../../shared/enterprise-modules";

export const SETUP_STEP_CODES = [
  "BUSINESS_IDENTITY",
  "ACCOUNTING",
  "INVENTORY",
  "CUSTOMERS_SUPPLIERS",
  "USERS_EMPLOYEES",
  "POS_CASHIERS",
  "LICENSES_COMPLIANCE",
  "VEHICLES_GPS",
  "CAMERAS",
  "EXTERNAL_INTEGRATIONS",
] as const;
export type SetupStepCode = (typeof SETUP_STEP_CODES)[number];

export const SETUP_STEP_STATES = [
  "NOT_STARTED",
  "DISCOVERED",
  "CONNECTED",
  "SNAPSHOT_COMPLETE",
  "MAPPED",
  "VALIDATED",
  "RECONCILED",
  "READY",
  "NEEDS_ATTENTION",
] as const;
export type SetupStepState = (typeof SETUP_STEP_STATES)[number];

export const SECTOR_TEMPLATE_IDS = [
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
export type SectorTemplateId = (typeof SECTOR_TEMPLATE_IDS)[number];

export const CAPABILITY_ACTIONS = [
  "VIEW", "CREATE", "EDIT", "APPROVE", "POST", "CANCEL", "EXPORT", "REPORT",
  "FINANCIAL", "INVENTORY", "EMPLOYEES", "POS", "CAMERAS", "GPS", "DOCUMENTS", "ADMIN",
] as const;
export type CapabilityAction = (typeof CAPABILITY_ACTIONS)[number];

export const CAPABILITY_SCOPE_DIMENSIONS = [
  "BRANCH", "WAREHOUSE", "DEPARTMENT", "POS", "CAMERA", "ACCOUNT", "COST_CENTER",
  "VEHICLE", "EMPLOYEE_GROUP", "TIME_WINDOW",
] as const;

export type SectorTemplateDefinition = {
  id: SectorTemplateId;
  labelAr: string;
  descriptionAr: string;
  modules: readonly ModuleCode[];
  defaultRoleKeys: readonly string[];
  suggestedSourceMethods: readonly string[];
  workflows: readonly string[];
  reports: readonly string[];
  alerts: readonly string[];
  reconciliationRules: readonly string[];
  terminology: Readonly<Record<string, string>>;
};

const baseRoles = ["business_owner", "general_manager", "accountant", "auditor", "read_only"] as const;

export const SECTOR_TEMPLATE_REGISTRY: readonly SectorTemplateDefinition[] = [
  {
    id: "SUPERMARKET_GROCERY", labelAr: "سوبرماركت وبقالة", descriptionAr: "فروع ونقاط بيع ومخزون وصلاحية وموردون وتسوية مبيعات.",
    modules: ["retail", "inventory", "purchasing", "accounting", "locations", "reports", "alerts", "integrations"],
    defaultRoleKeys: [...baseRoles, "cashier", "inventory_manager", "warehouse_manager", "purchasing_manager"],
    suggestedSourceMethods: ["POS", "ACCOUNTING", "CSV", "EXCEL", "READ_ONLY_DB"],
    workflows: ["PRODUCT_TO_BARCODE", "PURCHASING_TO_RECEIVING", "POS_SHIFT_TO_CASH_RECONCILIATION", "EXPIRY_AND_WASTE"],
    reports: ["SALES", "MARGIN", "INVENTORY_VALUE", "FAST_MOVING", "SLOW_MOVING", "EXPIRED", "CASH_VARIANCE", "BRANCH_COMPARISON"],
    alerts: ["LOW_STOCK", "EXPIRY", "CASH_SHORTAGE", "UNUSUAL_REFUND", "INVENTORY_MISMATCH", "PRICE_ANOMALY"],
    reconciliationRules: ["POS_VS_ACCOUNTING", "INVENTORY_VS_PURCHASES", "CASH_EXPECTED_VS_ACTUAL"],
    terminology: { item: "صنف", warehouse: "مستودع", register: "صندوق", branch: "فرع" },
  },
  {
    id: "SPARE_PARTS", labelAr: "قطع غيار", descriptionAr: "أرقام OEM وبدائل وتوافق مركبات ومخزون وموردون وضمان.",
    modules: ["inventory", "purchasing", "maintenance", "logistics", "accounting", "locations", "reports", "alerts", "integrations"],
    defaultRoleKeys: [...baseRoles, "inventory_manager", "warehouse_manager", "purchasing_manager"],
    suggestedSourceMethods: ["CSV", "EXCEL", "READ_ONLY_DB", "API", "ACCOUNTING"],
    workflows: ["PART_LOOKUP", "OEM_AND_ALTERNATIVE_MAPPING", "PURCHASING_TO_STOCK", "WARRANTY_REFERENCE"],
    reports: ["INVENTORY_VALUE", "SLOW_MOVING", "DEAD_STOCK", "SUPPLIER_PERFORMANCE", "PART_MARGIN"],
    alerts: ["LOW_STOCK", "DEAD_STOCK", "INVENTORY_MISMATCH", "PRICE_ANOMALY"],
    reconciliationRules: ["STOCK_VS_ACCOUNTING", "PURCHASE_VS_RECEIPT", "PART_NUMBER_DEDUPLICATION"],
    terminology: { item: "قطعة", warehouse: "مستودع", bin: "رف", customer: "عميل مركبة" },
  },
  {
    id: "RESTAURANT_BUFFET", labelAr: "مطعم وبوفيه", descriptionAr: "نقاط بيع ووصفات ومخزون ومشتريات وفروع.",
    modules: ["retail", "inventory", "purchasing", "accounting", "locations", "reports", "alerts"],
    defaultRoleKeys: [...baseRoles, "cashier", "inventory_manager", "purchasing_manager"], suggestedSourceMethods: ["POS", "CSV", "EXCEL"],
    workflows: ["POS_SHIFT", "RECIPE_TO_CONSUMPTION", "PURCHASE_TO_RECEIVING"], reports: ["SALES", "MARGIN", "WASTE"], alerts: ["LOW_STOCK", "CASH_SHORTAGE"], reconciliationRules: ["POS_VS_CASH", "PURCHASE_VS_STOCK"], terminology: { item: "مادة", branch: "فرع" },
  },
  {
    id: "WORKSHOP", labelAr: "ورشة", descriptionAr: "أوامر صيانة وقطع ومهام وفنيون ومركبات.",
    modules: ["maintenance", "inventory", "purchasing", "accounting", "logistics", "locations", "reports"],
    defaultRoleKeys: [...baseRoles, "inventory_manager", "warehouse_worker"], suggestedSourceMethods: ["CSV", "EXCEL", "API"],
    workflows: ["WORK_ORDER", "PARTS_ISSUE", "TECHNICIAN_ASSIGNMENT"], reports: ["WORK_ORDER", "PART_USAGE"], alerts: ["LOW_STOCK"], reconciliationRules: ["PARTS_TO_WORK_ORDER"], terminology: { item: "قطعة", employee: "فني" },
  },
  {
    id: "LOGISTICS", labelAr: "لوجستيات", descriptionAr: "شحنات ورحلات وأساطيل وسائقون وتتبع وإثبات تسليم.",
    modules: ["logistics", "locations", "accounting", "integrations", "reports", "alerts"],
    defaultRoleKeys: [...baseRoles, "driver"], suggestedSourceMethods: ["GPS_IOT", "API", "CSV", "ACCOUNTING"],
    workflows: ["ORDER_TO_SHIPMENT", "TRIP_TO_DELIVERY_EVIDENCE", "VEHICLE_TO_GPS"], reports: ["SHIPMENT", "TRIP", "FLEET"], alerts: ["DELIVERY_EXCEPTION", "GPS_EXCEPTION"], reconciliationRules: ["SHIPMENT_VS_INVOICE"], terminology: { item: "شحنة", vehicle: "مركبة" },
  },
  {
    id: "GENERAL_TRADING", labelAr: "تجارة عامة", descriptionAr: "عملاء وموردون ومخزون ومشتريات ومحاسبة.",
    modules: ["crm", "purchasing", "inventory", "accounting", "reports", "alerts"], defaultRoleKeys: [...baseRoles, "purchasing_manager", "inventory_manager"], suggestedSourceMethods: ["ACCOUNTING", "CSV", "EXCEL"], workflows: ["QUOTE_TO_INVOICE", "PURCHASE_TO_RECEIVING"], reports: ["SALES", "PAYABLES", "RECEIVABLES"], alerts: ["LOW_STOCK"], reconciliationRules: ["INVOICE_VS_PAYMENT"], terminology: { item: "صنف" },
  },
  {
    id: "SERVICES_OFFICE", labelAr: "مكتب خدمات", descriptionAr: "عملاء وملفات ووثائق وفواتير ومهام.",
    modules: ["office_services", "crm", "accounting", "documents", "reports"], defaultRoleKeys: [...baseRoles], suggestedSourceMethods: ["DOCUMENT", "CSV", "ACCOUNTING"], workflows: ["CASE_TO_DOCUMENT", "SERVICE_TO_INVOICE"], reports: ["SERVICE", "REVENUE"], alerts: ["DOCUMENT_EXPIRY"], reconciliationRules: ["INVOICE_VS_PAYMENT"], terminology: { customer: "عميل", document: "مستند" },
  },
  {
    id: "FACTORY", labelAr: "مصنع", descriptionAr: "إنتاج وجودة ومواد خام وصيانة ومخزون ومراقبة موقعية.",
    modules: ["manufacturing", "crm", "inventory", "purchasing", "accounting", "hr", "locations", "monitoring", "maintenance", "ai_services", "alerts", "integrations", "reports"], defaultRoleKeys: [...baseRoles, "inventory_manager", "camera_monitor"], suggestedSourceMethods: ["CSV", "READ_ONLY_DB", "ACCOUNTING", "CAMERA_NVR"], workflows: ["PRODUCTION_BATCH", "MATERIAL_CONSUMPTION"], reports: ["PRODUCTION", "QUALITY"], alerts: ["MATERIAL_SHORTAGE", "CAMERA_OFFLINE", "DEVICE_OFFLINE"], reconciliationRules: ["PRODUCTION_VS_INVENTORY"], terminology: { item: "مادة", warehouse: "مستودع" },
  },
  {
    id: "FARM_AGRICULTURE", labelAr: "مزرعة وزراعة", descriptionAr: "حقول ومحاصيل وإنتاج ومخزون وتخزين بارد.",
    modules: ["agriculture", "inventory", "purchasing", "accounting", "locations", "reports"], defaultRoleKeys: [...baseRoles, "inventory_manager"], suggestedSourceMethods: ["CSV", "GPS_IOT", "EXCEL"], workflows: ["FIELD_TO_CROP_CYCLE", "HARVEST_TO_INVENTORY"], reports: ["CROP", "YIELD"], alerts: ["COLD_CHAIN_EXCEPTION"], reconciliationRules: ["HARVEST_VS_INVENTORY"], terminology: { item: "محصول", warehouse: "مخزن" },
  },
  {
    id: "MULTI_BRANCH_COMPANY", labelAr: "شركة متعددة الفروع", descriptionAr: "فروع ومستودعات وصلاحيات ونقل مخزون ومقارنة أداء.",
    modules: ["locations", "inventory", "accounting", "hr", "reports", "alerts"], defaultRoleKeys: [...baseRoles, "branch_manager", "warehouse_manager", "hr_manager"], suggestedSourceMethods: ["CSV", "EXCEL", "ACCOUNTING", "POS"], workflows: ["BRANCH_CONFIGURATION", "INTERBRANCH_TRANSFER"], reports: ["BRANCH_COMPARISON", "INVENTORY_VALUE"], alerts: ["BRANCH_VARIANCE"], reconciliationRules: ["BRANCH_TO_HQ"], terminology: { branch: "فرع", warehouse: "مستودع" },
  },
] as const;

export function sectorTemplate(id: SectorTemplateId): SectorTemplateDefinition {
  const selected = SECTOR_TEMPLATE_REGISTRY.find((template) => template.id === id);
  if (!selected) throw new Error(`UNKNOWN_SECTOR_TEMPLATE:${id}`);
  return selected;
}

export type TemplateCompositionInput = {
  templateId: SectorTemplateId;
  businessSize: "MICRO" | "SMALL" | "MEDIUM" | "ENTERPRISE";
  branchModel: "SINGLE" | "MULTI_BRANCH";
  warehouseModel: "NONE" | "SINGLE" | "CENTRAL_AND_BRANCH";
  posEnabled: boolean;
  accountingEnabled: boolean;
  deliveryEnabled: boolean;
  fleetEnabled: boolean;
  hrEnabled: boolean;
  complianceEnabled: boolean;
};

export function composeTemplate(input: TemplateCompositionInput) {
  const template = sectorTemplate(input.templateId);
  const proposal: ModuleCode[] = [...template.modules];
  if (input.branchModel === "MULTI_BRANCH") proposal.push("locations", "reports");
  if (input.warehouseModel !== "NONE") proposal.push("inventory", "locations");
  if (input.posEnabled) proposal.push("retail");
  if (input.accountingEnabled) proposal.push("accounting");
  if (input.deliveryEnabled || input.fleetEnabled) proposal.push("logistics");
  if (input.hrEnabled) proposal.push("hr");
  if (input.complianceEnabled) proposal.push("documents", "alerts", "integrations");
  return {
    template,
    modules: normalizeEnabledModules(proposal),
    roleTemplateKeys: Array.from(new Set(template.defaultRoleKeys)),
    steps: SETUP_STEP_CODES,
  };
}

/** Every canonical module automatically receives the bounded default capability set. */
export function dynamicCapabilityRegistry() {
  return MODULE_CODES.map((moduleCode) => ({
    moduleCode,
    actions: [...CAPABILITY_ACTIONS],
    scopeDimensions: [...CAPABILITY_SCOPE_DIMENSIONS],
  }));
}
