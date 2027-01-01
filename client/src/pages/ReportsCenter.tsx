import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Download, Printer } from "lucide-react";
import { HRBSectorShell } from "@/components/HRBSectorShell";
import type { ModuleCode } from "@shared/enterprise-modules";
import { printRows, downloadRows } from "@/finance/reportTools.mjs";

type ReportType = "financial" | "operational" | "hr" | "inventory" | "logistics";
const REPORT_TYPES: { value: ReportType; label: string; requiredModule: ModuleCode }[] = [
  { value: "financial", label: "قائمة الدخل", requiredModule: "accounting" },
  { value: "operational", label: "ملخص التشغيل", requiredModule: "dashboard" },
  { value: "hr", label: "الموظفون", requiredModule: "hr" },
  { value: "inventory", label: "المخزون", requiredModule: "inventory" },
  { value: "logistics", label: "النقل والتوصيل", requiredModule: "logistics" },
];

type Rows = (string | number)[][];

function incomeRows(data: {
  dateFrom: string; dateTo: string; revenue: number; expenses: number; netProfit: number;
  lines: { code: string; name: string; type: string; amount: string }[];
}): Rows {
  if (!data.lines.length) return [];
  return [
    ["من", "إلى", "النوع", "رمز الحساب", "الحساب", "ريال سعودي"],
    ...data.lines.map(line => [data.dateFrom, data.dateTo, line.type === "revenue" ? "إيراد" : "مصروف",
      line.code, line.name, line.amount]),
    [data.dateFrom, data.dateTo, "الإجمالي", "", "الإيرادات", data.revenue.toFixed(2)],
    [data.dateFrom, data.dateTo, "الإجمالي", "", "المصروفات", data.expenses.toFixed(2)],
    [data.dateFrom, data.dateTo, "النتيجة", "", "صافي الربح أو الخسارة", data.netProfit.toFixed(2)],
  ];
}

function snapshotRows(metrics: Record<string, unknown>, updated: number): Rows {
  const results: Rows = [];
  const timestamp = new Date(updated).toLocaleString("ar-SA-u-ca-gregory", { timeZone: "Asia/Riyadh" });
  for (const [name, value] of Object.entries(metrics)) {
    if ((typeof value === "number" && Number.isFinite(value)) || (typeof value === "string" && value.trim())) {
      results.push([name, value, timestamp]);
    }
  }
  return results.length ? [["المؤشر", "القيمة", "وقت القراءة بتوقيت الرياض"], ...results] : [];
}

export default function ReportsCenter() {
  const [selectedType, setSelectedType] = useState<ReportType | null>(null);
  const [error, setError] = useState("");
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Riyadh" }).format(new Date());
  const [dateFrom, setFrom] = useState(today.slice(0, 8) + "01");
  const [dateTo, setTo] = useState(today);
  const modulesQuery = trpc.modules.current.useQuery(undefined, { retry: 1 });
  const enabledModules = modulesQuery.data?.enabledModules ?? [];
  const canShowShipments = enabledModules.includes("logistics");
  const availableReportTypes = REPORT_TYPES.filter(report => enabledModules.includes(report.requiredModule));
  const selectedReport = availableReportTypes.find(report => report.value === selectedType) ?? availableReportTypes[0];
  const type = modulesQuery.isError ? undefined : selectedReport?.value;
  const valid = Boolean(dateFrom && dateTo && dateFrom <= dateTo);
  const financial = trpc.accountingBaseline.incomeStatement.useQuery({ dateFrom, dateTo }, {
    enabled: type === "financial" && valid, retry: false,
  });
  const summary = trpc.dashboard.reportSummary.useQuery(undefined, {
    enabled: type === "operational" || type === "logistics", retry: false,
  });
  const hr = trpc.hr.getStats.useQuery(undefined, { enabled: type === "hr", retry: false });
  const inventory = trpc.inventory.getStats.useQuery(undefined, { enabled: type === "inventory", retry: false });
  const query = type === "financial" ? financial : type === "hr" ? hr : type === "inventory" ? inventory : summary;
  const isFinancial = type === "financial";
  let rows: Rows = [];
  if (!query.isFetching && !query.isError && !query.isPlaceholderData) {
    if (isFinancial && valid && financial.data?.dateFrom === dateFrom && financial.data.dateTo === dateTo) {
      rows = incomeRows(financial.data);
    } else if (type === "hr" && hr.data) {
      rows = snapshotRows({ "الموظفون": hr.data.total, "الموظفون النشطون": hr.data.active }, hr.dataUpdatedAt);
    } else if (type === "inventory" && inventory.data) {
      rows = snapshotRows({ "عدد الأصناف": inventory.data.sku_count, "إجمالي الكمية": inventory.data.total_quantity,
        "قيمة المخزون بالريال": inventory.data.inventory_value, "أصناف منخفضة المخزون": inventory.data.low_stock_count,
        "أصناف نافدة": inventory.data.out_of_stock_count }, inventory.dataUpdatedAt);
    } else if (summary.data && (type === "logistics" || type === "operational")) {
      const s = summary.data;
      rows = snapshotRows(type === "logistics"
        ? { "الشحنات": s.shipments, "الرحلات": s.trips, "المركبات": s.vehicles, "السائقون": s.drivers }
        : { "الفروع": s.locations, "العملاء": s.customers,
            ...(canShowShipments ? { "الشحنات": s.shipments } : {}),
            ...(enabledModules.includes("accounting") ? { "الفواتير": s.invoices } : {}) },
        summary.dataUpdatedAt);
    }
  }

  const title = (selectedReport?.label ?? "") + (isFinancial ? ` من ${dateFrom} إلى ${dateTo}` : " • لقطة عند آخر قراءة");
  function save(kind: "print" | "xlsx") {
    if (!rows.length || !type) return;
    setError("");
    try {
      if (kind === "print") printRows(title, rows);
      else downloadRows(title, rows);
    } catch { setError("تعذّر تجهيز التقرير. أعد المحاولة من المتصفح."); }
  }

  return (
    <HRBSectorShell title="مركز التقارير" subtitle="اختر تقريرًا لمعاينة البيانات قبل تنزيلها"
      backHref="/workspace" backLabel="مساحة العمل">
      <section dir="rtl" className="space-y-5 p-4 text-white">
        <div className="flex flex-wrap gap-2">
          {availableReportTypes.map(rt => (
            <button key={rt.value} aria-pressed={rt.value === type}
              onClick={() => { setSelectedType(rt.value); setError(""); }}
              className={`rounded-xl px-4 py-2 text-sm ${rt.value === type ? "bg-blue-600" : "bg-white/10"}`}>
              {rt.label}
            </button>
          ))}
        </div>
        {modulesQuery.isError ? <p role="alert">تعذّر تحميل صلاحيات التقارير.</p>
          : modulesQuery.isLoading ? <p>جارٍ تحميل الخدمات…</p>
          : !type ? <p>لا توجد تقارير متاحة لحسابك.</p> : <>
            {isFinancial && <div className="flex flex-wrap gap-4 text-sm">
              <label>من <input className="rounded-lg bg-white p-2 text-slate-900" type="date" value={dateFrom}
                onChange={e => { setFrom(e.target.value); setError(""); }} /></label>
              <label>إلى <input className="rounded-lg bg-white p-2 text-slate-900" type="date" value={dateTo}
                onChange={e => { setTo(e.target.value); setError(""); }} /></label>
            </div>}
            <h2 className="font-semibold">{title}</h2>
            {isFinancial && <p className="text-sm text-slate-300">تشمل القائمة قيود الإيرادات والمصروفات المرحّلة فقط.</p>}
            {isFinancial && !valid ? <p role="alert">اختر تاريخ بداية يسبق تاريخ النهاية أو يساويه.</p>
              : query.isFetching ? <p role="status">جارٍ قراءة التقرير…</p>
              : query.isError ? <p role="alert">تعذّر تحميل التقرير. تحقّق من صلاحية الوصول وأعد المحاولة.</p>
              : !rows.length ? <p>لا توجد بيانات متاحة لهذا الاختيار.</p>
              : <>
                <div className="overflow-auto rounded-xl border border-white/15">
                  <table className="w-full text-right text-sm">
                    <thead className="bg-white/10"><tr>{rows[0].map((cell,i) => <th key={i} className="p-3">{cell}</th>)}</tr></thead>
                    <tbody>{rows.slice(1).map((row,i) => <tr className="border-t border-white/10" key={i}>
                      {row.map((cell,j) => <td key={j} className="whitespace-nowrap p-3"><bdi>{cell}</bdi></td>)}
                    </tr>)}</tbody>
                  </table>
                </div>
                <div className="flex flex-wrap gap-3">
                  <button className="rounded-xl bg-blue-600 px-4 py-2" onClick={() => save("print")}>
                    <Printer className="ml-2 inline" size={16} />طباعة أو حفظ PDF
                  </button>
                  <button className="rounded-xl bg-white/10 px-4 py-2" onClick={() => save("xlsx")}>
                    <Download className="ml-2 inline" size={16} />تنزيل Excel
                  </button>
                </div>
                {error && <p role="alert">{error}</p>}
              </>}
          </>}
      </section>
    </HRBSectorShell>
  );
}
