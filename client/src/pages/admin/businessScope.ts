import type { ModuleCode } from "@shared/enterprise-modules";

// UI membership only. The engine still authorizes each operation.
const businessModules = new Set<string>([
  "dashboard", "crm", "purchasing", "inventory", "accounting", "hr", "documents",
  "locations", "analytics", "ai_services", "alerts", "integrations", "reports",
  "settings", "admin", "logistics", "monitoring", "manufacturing", "construction",
  "retail", "maintenance",
] satisfies ModuleCode[]);

export const isBusinessModule = (id: string) => businessModules.has(id);

export function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((key): key is string => typeof key === "string") : [];
}

// On update, keep grants outside this editor exactly where they were.
// New roles and copies never pass the original grants into this function.
export function businessSelection<T extends string>(
  editable: readonly T[], selected: readonly T[], original: readonly T[] = [],
): T[] {
  const allowed = new Set(editable);
  return [...new Set([
    ...original.filter(key => !allowed.has(key)),
    ...selected.filter(key => allowed.has(key)),
  ])];
}

export function roleScopeRules(value: unknown): Record<string, string[]> {
  if (value === null || typeof value !== "object" || Array.isArray(value) ||
      !Object.values(value).every(ids => Array.isArray(ids) && ids.every(id => typeof id === "string"))) {
    throw new Error("تعذر قراءة نطاق الدور. أعد تحميل القالب قبل حفظ التعديل.");
  }
  return value as Record<string, string[]>;
}
