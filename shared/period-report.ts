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
  const dateTo = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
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
  return Boolean(tenantId && data && data.tenantId === tenantId && data.kind === kind
    && data.period === period && data.metrics.every(({value}) => Number.isFinite(value)));
}
