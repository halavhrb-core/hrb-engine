// The report period is a calendar interval to date, in the business timezone.
// Both the screen and the two files use the same server-generated snapshot.
export const REPORT_PERIODS = ["week", "month", "quarter", "year"] as const;
export const REPORT_KINDS = ["financial", "operational", "hr", "inventory", "logistics"] as const;
export type ReportPeriod = typeof REPORT_PERIODS[number];
export type ReportKind = typeof REPORT_KINDS[number];
export const REPORTS = {
  financial: { label: "التقرير المالي", module: "accounting", permission: "accounting", description: "الإيرادات والمصروفات من القيود المرحلة فقط. النتيجة أولية قبل الإقفال." },
  operational: { label: "التقرير التشغيلي", module: "alerts", permission: "alerts", description: "التنبيهات التي ظهرت أول مرة في الفترة وحالتها الحالية." },
  hr: { label: "الموارد البشرية", module: "hr", permission: "hr", description: "سجلات الحضور والتأخر والغياب والإجازات حسب يوم الدوام." },
  inventory: { label: "المخزون العام", module: "inventory", permission: "inventory", description: "عدد الحركات المسجلة حسب تاريخ الحركة، دون دفاتر القطع والبقالة المنفصلة." },
  logistics: { label: "النقل والتوصيل", module: "logistics", permission: "fleet", description: "الشحنات المنشأة خلال الفترة وحالتها الحالية." },
} as const;

export interface PeriodReport {
  tenantId: string;
  kind: ReportKind;
  period: ReportPeriod;
  dateFrom: string;
  dateTo: string;
  generatedAt: string;
  metrics: Array<{ label: string; value: number }>;
}

export function canReadReport(
  kind: ReportKind,
  enabled: readonly string[],
  permissions: readonly string[],
) {
  const rule = REPORTS[kind];
  return enabled.includes("reports") && permissions.includes("reports")
    && enabled.includes(rule.module) && permissions.includes(rule.permission);
}

export function reportDates(period: ReportPeriod, now: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const part = (type: "year" | "month" | "day") => parts.find(p => p.type === type)!.value;
  const dateTo = `${part("year")}-${part("month")}-${part("day")}`;
  // Work with date-only values. UTC calendar math keeps the host timezone out.
  const start = new Date(dateTo + "T00:00:00Z");
  if (period === "week") start.setUTCDate(start.getUTCDate() - start.getUTCDay());
  else if (period === "month") start.setUTCDate(1);
  else if (period === "quarter") start.setUTCMonth(Math.floor(start.getUTCMonth() / 3) * 3, 1);
  else start.setUTCMonth(0, 1);
  return { dateFrom: start.toISOString().slice(0, 10), dateTo };
}

export function isMatchingReport(
  data: PeriodReport | undefined, kind: ReportKind, period: ReportPeriod, tenantId: string,
): data is PeriodReport {
  if (!tenantId || !data || data.tenantId !== tenantId || data.kind !== kind
    || data.period !== period || !REPORT_PERIODS.includes(period) || !REPORT_KINDS.includes(kind)
    || !Array.isArray(data.metrics) || !data.metrics.every(metric =>
      typeof metric?.label === "string" && metric.label.trim().length > 0 && Number.isFinite(metric.value))
    || typeof data.generatedAt !== "string"
    || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(data.generatedAt)) return false;
  // The server snapshot determines the Riyadh day. The client clock may differ.
  const generated = new Date(data.generatedAt);
  if (!Number.isFinite(generated.getTime())
    || generated.toISOString().slice(0, 19) !== data.generatedAt.slice(0, 19)) return false;
  const expected = reportDates(period, generated);
  return data.dateFrom === expected.dateFrom && data.dateTo === expected.dateTo;
}
