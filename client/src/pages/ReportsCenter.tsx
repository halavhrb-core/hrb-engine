import { useEffect, useRef, useState } from "react";
import { Activity, DollarSign, Download, Package, Truck, Users } from "lucide-react";
import { HRBSectorShell } from "@/components/HRBSectorShell";
import { trpc } from "@/lib/trpc";
import { downloadReport } from "@/lib/reportDownload";
import {
  REPORTS, REPORT_KINDS, REPORT_PERIODS, canReadReport, isMatchingReport,
  type ReportKind, type ReportPeriod,
} from "@shared/period-report";

const icons = { financial: DollarSign, operational: Activity, hr: Users, inventory: Package, logistics: Truck };
const periods = { week: "الأسبوع", month: "الشهر", quarter: "الربع", year: "السنة" };

function ReportPreview({ kind, period, scope }: { kind: ReportKind; period: ReportPeriod; scope: string }) {
  const [exporting, setExporting] = useState(false);
  const [failed, setFailed] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const report = REPORTS[kind];
  const query = trpc.dashboard.periodReport.useQuery({ kind, period, scope }, {
    retry: false, gcTime: 0, refetchOnMount: "always",
  });

  if (query.isLoading || query.isFetching) return <p role="status">جارٍ تحميل تقرير الفترة…</p>;
  if (query.isError || !isMatchingReport(query.data, kind, period, scope)) {
    return <div role="alert">
      تعذّر التحقق من التقرير أو الصلاحية.
      <button type="button" className="mx-2 underline" onClick={() => void query.refetch()}>إعادة المحاولة</button>
    </div>;
  }
  const snapshot = query.data;
  const formatter = new Intl.NumberFormat("ar-SA-u-nu-latn", {
    minimumFractionDigits: kind === "financial" ? 2 : 0,
    maximumFractionDigits: kind === "financial" ? 2 : 0,
  });

  async function save(format: "pdf" | "xlsx") {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setFailed(false);
    setExporting(true);
    try {
      // Re-authorize at export time. If the data changed, show the updated
      // report first rather than silently exporting an unseen result.
      const fresh = await query.refetch({ throwOnError: true });
      if (controller.signal.aborted) return;
      if (!isMatchingReport(fresh.data, kind, period, scope)
        || fresh.data.dateFrom !== snapshot.dateFrom || fresh.data.dateTo !== snapshot.dateTo
        || JSON.stringify(fresh.data.metrics) !== JSON.stringify(snapshot.metrics)) {
        setFailed(true);
        return;
      }
      await downloadReport(fresh.data, report.label, report.description, format, controller.signal);
    } catch {
      setFailed(true);
    } finally {
      active.current = null;
      setExporting(false);
    }
  }

  return <section className="rounded-2xl border border-white/15 p-4 space-y-3" aria-label={report.label}>
    <h3 className="text-base font-semibold">{report.label}</h3>
    <p className="text-sm text-slate-300">
      من <bdi>{snapshot.dateFrom}</bdi> إلى <bdi>{snapshot.dateTo}</bdi> بتوقيت الرياض
    </p>
    <p className="text-sm text-slate-300">{report.description}</p>
    {!snapshot.metrics.length ? <p role="status">لا توجد سجلات في الفترة المحددة.</p> : <>
      <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {snapshot.metrics.map(metric => (
          <div key={metric.label} className="rounded-xl p-3 bg-white/5">
            <dt className="text-sm text-slate-300">{metric.label}</dt>
            <dd className="text-lg font-bold"><bdi>{formatter.format(metric.value)}</bdi></dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-3">
        {(["pdf", "xlsx"] as const).map(format => (
          <button key={format} type="button" disabled={exporting} onClick={() => void save(format)}
            className="rounded-xl bg-indigo-700 px-4 py-3 font-semibold disabled:opacity-60">
            <Download size={16} className="inline ml-2" />
            {format === "pdf" ? "تصدير PDF" : "تصدير Excel"}
          </button>
        ))}
      </div>
    </>}
    {failed && <p role="alert">تغيّرت البيانات أو تعذّر إنشاء الملف. راجع التقرير الحالي ثم أعد المحاولة.</p>}
  </section>;
}

export default function ReportsCenter() {
  const [selected, setSelected] = useState<ReportKind | null>(null);
  const [period, setPeriod] = useState<ReportPeriod>("month");
  const modulesQuery = trpc.modules.current.useQuery(undefined, { retry: 1, refetchOnMount: "always" });
  const config = modulesQuery.data;
  const scope = config?.tenant.id ?? "";
  const available = config && !config.access.isPlatformOwner
    ? REPORT_KINDS.filter(kind => canReadReport(kind, config.enabledModules, config.access.permissions))
    : [];
  const current = selected && available.includes(selected) ? selected : available[0];

  return (
    <HRBSectorShell title="مركز التقارير" subtitle="ملخصات المؤسسة للفترة الحالية حتى اليوم"
      backHref="/workspace" backLabel="مساحة العمل">
      <div dir="rtl" className="space-y-4 p-4 text-white">
        <div className="flex flex-wrap gap-2" aria-label="الفترة">
          {REPORT_PERIODS.map(key => (
            <button key={key} type="button" onClick={() => setPeriod(key)} aria-pressed={period === key}
              className="rounded-lg bg-white/10 px-3 py-2 text-sm aria-pressed:bg-indigo-700">
              {periods[key]}
            </button>
          ))}
        </div>
        {period === "week" && <p className="text-sm text-slate-300">يبدأ الأسبوع يوم الأحد.</p>}
        {modulesQuery.isFetching ? <p role="status">جارٍ التحقق من الصلاحيات…</p>
          : modulesQuery.isError ? <p role="alert">تعذّر التحقق من صلاحيات المؤسسة.</p>
          : !current || !scope ? <p role="status">لا توجد تقارير متاحة ضمن صلاحياتك الحالية.</p>
          : <>
            <div className="flex flex-wrap gap-2" aria-label="نوع التقرير">
              {available.map(kind => {
                const Icon = icons[kind];
                return <button key={kind} type="button" onClick={() => setSelected(kind)}
                  aria-pressed={current === kind}
                  className="rounded-xl border border-white/15 px-3 py-2 text-sm aria-pressed:border-indigo-400 aria-pressed:bg-indigo-700/30">
                  <Icon size={16} className="inline ml-2" />{REPORTS[kind].label}
                </button>;
              })}
            </div>
            <ReportPreview key={scope + "/" + current + "/" + period} scope={scope} kind={current} period={period} />
          </>}
      </div>
    </HRBSectorShell>
  );
}
