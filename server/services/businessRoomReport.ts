import type { EnterpriseAccessContext } from "../auth/enterpriseAccess";
import { operationsSnapshot } from "./operationsSnapshot";

export type LedgerSummary = {
  dateFrom: string; dateTo: string; revenue: number; expenses: number; netProfit: number;
  lines: Array<{ id: number; code: string; type: string; amount: string }>;
};
export function riyadhBusinessDate(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
export async function businessRoomReport(
  access: EnterpriseAccessContext,
  loadLedger: (date: string) => Promise<LedgerSummary>,
  now = new Date(),
  loadOperations = operationsSnapshot,
) {
  const date = riyadhBusinessDate(now);
  const has = (m: string) => access.enabledModules.includes(m as never) && access.permissions.includes(m);
  const operational = await loadOperations(access);
  // This is an assembled read, not a transactionally sealed snapshot or a day-close.
  if (operational.tenantId !== access.tenantId) throw new Error("REPORT_TENANT_MISMATCH");
  let finance: {
    state: "RESTRICTED" | "UNAVAILABLE" | "EMPTY" | "PROVISIONAL";
    revenue: number | null; expenses: number | null; postedResult: number | null;
    accountIds: number[]; reason: string;
  } = { state: "RESTRICTED", revenue: null, expenses: null, postedResult: null, accountIds: [], reason: "هذا المحور غير متاح ضمن صلاحياتك الحالية." };
  if (has("accounting")) {
    try {
      const ledger = await loadLedger(date);
      if (ledger.dateFrom !== date || ledger.dateTo !== date ||
          ![ledger.revenue, ledger.expenses, ledger.netProfit].every(Number.isFinite) ||
          Math.abs(ledger.revenue - ledger.expenses - ledger.netProfit) > 0.01) throw new Error("INVALID_LEDGER_SUMMARY");
      finance = ledger.lines.length
        ? { state: "PROVISIONAL", revenue: ledger.revenue, expenses: ledger.expenses, postedResult: ledger.netProfit,
            accountIds: ledger.lines.map(l => l.id), reason: "نتيجة القيود المرحلة للفترة؛ ليست صافي الربح التشغيلي المعتمد. يلزم التحقق من المرجع المالي والإقفال وتصنيف الحسابات." }
        : { state: "EMPTY", revenue: null, expenses: null, postedResult: null, accountIds: [], reason: "لا توجد قيود إيراد أو مصروف مرحلة للفترة؛ لا يمكن استنتاج أن الربح صفر." };
    } catch {
      finance = { state: "UNAVAILABLE", revenue: null, expenses: null, postedResult: null, accountIds: [], reason: "تعذر التحقق من القيود المحاسبية؛ لم تُستبدل البيانات الناقصة بأصفار." };
    }
  }
  const unknown = (key: string, label: string, reason: string) => ({ key, label, value: null, state: "UNVERIFIED" as const, reason });
  const permittedMetrics = operational.metrics.filter(m => {
    const module = m.key === "invoices" ? "accounting" : ["products", "lowStock", "movementsToday"].includes(m.key) ? "inventory"
      : ["employees", "presentNow"].includes(m.key) ? "hr" : ["devices", "unverifiedDevices"].includes(m.key) ? "monitoring"
      : m.key === "sites" ? "locations" : null;
    // Cross-module aggregate alerts are excluded: an alerts grant alone must not disclose HR/inventory counts.
    return module !== null && has(module);
  });
  return {
    tenantId: access.tenantId, businessDate: date, timezone: "Asia/Riyadh",
    generatedAt: now.toISOString(), status: "PARTIAL_READ_ONLY" as const,
    closedDay: false, sealedSnapshot: false, execution: "NOT_PERFORMED" as const,
    finance,
    keyIndicators: has("accounting") ? [
      unknown("operatingProfit", "الربح التشغيلي", "يحتاج إقفال الفترة، تكلفة المبيعات وتصنيف المصروفات ومرجعًا ماليًا معتمدًا."),
      unknown("availableLiquidity", "السيولة بعد الالتزامات", "تحتاج أرصدة نقدية متحققة والتزامات مؤرخة وأفقًا زمنيًا محددًا."),
      unknown("tiedCapital", "رأس المال المقيد", "يحتاج تقييم المخزون والذمم والمخصصات من مصادر متطابقة دون ازدواج."),
    ] : [],
    sections: [
      { key: "finance", title: "المال والربحية", available: has("accounting"), metrics: permittedMetrics.filter(m => m.key === "invoices"), gaps: ["مطابقة المرجع المالي والإقفال والتكلفة والتحصيلات والذمم."] },
      { key: "inventory", title: "المخزون", available: has("inventory"), metrics: permittedMetrics.filter(m => ["products", "lowStock", "movementsToday"].includes(m.key)), gaps: ["تقييم الراكد والتالف ودوران الأصناف وهامشها يحتاج حركات وتكاليف موثقة."] },
      { key: "operations", title: "التشغيل والموظفون", available: has("hr") || has("monitoring") || has("locations"), metrics: permittedMetrics.filter(m => !["invoices", "products", "lowStock", "movementsToday"].includes(m.key)), gaps: ["الأعداد المسجلة لا تثبت إنتاجية العامل أو الهدر أو اتصال الكاميرا فعليًا."] },
      { key: "market", title: "السوق والعملاء", available: has("crm"), metrics: [], gaps: ["لا تتوفر هنا مقارنة سوق مؤرخة أو نسبة مبيعات موثقة إلى حملة."] },
      { key: "decisions", title: "المستقبل والقرارات", available: true, metrics: [], gaps: ["التوقعات والبوابات الخمس المستقلة لم تُنفذ بعد؛ لا توجد توصية معتمدة أو إجراء مالي تلقائي."] },
    ],
    sources: [
      { reference: "operationsSnapshot", observedAt: operational.refreshedAt, scope: "SERVER_AUTHORIZED_TENANT" },
      ...(finance.state === "PROVISIONAL" || finance.state === "EMPTY"
        ? [{ reference: "accountingBaseline.incomeStatement", observedAt: now.toISOString(), scope: "POSTED_LEDGER_ONLY" }] : []),
    ],
  };
}
