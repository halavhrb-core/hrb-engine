import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock3,
  Eye,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { trpc } from "@/lib/trpc";

type AlertState = "OPEN" | "ACKNOWLEDGED" | "RESOLVED";
type AlertRow = {
  alertId: string;
  branchId: number | null;
  siteName: string | null;
  alertType: string;
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  state: AlertState;
  title: string;
  detail: string;
  sourceType: string;
  sourceRef: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
};

const stateLabels: Record<AlertState, string> = {
  OPEN: "مفتوح",
  ACKNOWLEDGED: "تم الاطلاع",
  RESOLVED: "تم الحل",
};

const severityLabels: Record<AlertRow["severity"], string> = {
  CRITICAL: "حرج",
  HIGH: "عالٍ",
  MEDIUM: "متوسط",
  LOW: "منخفض",
};

function severityClass(severity: AlertRow["severity"]) {
  if (severity === "CRITICAL") return "border-red-200 bg-red-50 text-red-900";
  if (severity === "HIGH")
    return "border-orange-200 bg-orange-50 text-orange-900";
  if (severity === "MEDIUM")
    return "border-amber-200 bg-amber-50 text-amber-900";
  return "border-blue-200 bg-blue-50 text-blue-900";
}

export default function AlertsCenter() {
  const utils = trpc.useUtils();
  const [state, setState] = useState<AlertState | "ALL">("OPEN");

  const list = trpc.operationalAlerts.list.useQuery(
    { state: state === "ALL" ? undefined : state, limit: 100 },
    { retry: 1, refetchOnWindowFocus: true }
  );

  const reconcile = trpc.operationalAlerts.reconcile.useMutation({
    async onSuccess() {
      await utils.operationalAlerts.list.invalidate();
    },
  });

  const acknowledge = trpc.operationalAlerts.acknowledge.useMutation({
    async onSuccess() {
      await utils.operationalAlerts.list.invalidate();
    },
  });

  const resolve = trpc.operationalAlerts.resolve.useMutation({
    async onSuccess() {
      await utils.operationalAlerts.list.invalidate();
    },
  });

  useEffect(() => {
    if (!reconcile.isIdle) return;
    reconcile.mutate();
    // One server reconciliation on entry; later refreshes are explicit or window-driven.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const alerts = (list.data ?? []) as AlertRow[];
  const counts = useMemo(
    () => ({
      critical: alerts.filter(item => item.severity === "CRITICAL").length,
      high: alerts.filter(item => item.severity === "HIGH").length,
    }),
    [alerts]
  );

  return (
    <main className="min-h-screen bg-slate-50 p-4 md:p-6" dir="rtl">
      <div className="mx-auto max-w-6xl space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div>
            <div className="flex items-center gap-2">
              <Bell className="h-6 w-6 text-blue-700" />
              <h1 className="text-2xl font-black text-slate-950">
                مركز التنبيهات
              </h1>
            </div>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
              يعرض HRB تنبيهات مشتقة من بيانات المؤسسة الفعلية فقط: انقطاع جهاز
              أو كاميرا، انخفاض مخزون، مهمة متأخرة، مشكلة حضور، أو مسح موقع غير
              مكتمل.
            </p>
          </div>
          <button
            type="button"
            onClick={() => reconcile.mutate()}
            disabled={reconcile.isPending}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
          >
            {reconcile.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            تحديث من المصادر
          </button>
        </header>

        {reconcile.data ? (
          <section className="rounded-2xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950">
            تمت مطابقة المصادر: {reconcile.data.observed} حالة تحتاج انتباه
            حاليًا، وحُلّت تلقائيًا {reconcile.data.autoResolved} حالة لم تعد
            قائمة.
          </section>
        ) : null}

        {list.isError || reconcile.isError ? (
          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
            تعذر تحديث مركز التنبيهات. إذا كانت المؤسسة لم تكمل بوابة التفعيل
            والبيانات الحقيقية، سيبقى المركز مقفلاً حتى اكتمالها.
          </section>
        ) : null}

        <section className="grid gap-3 sm:grid-cols-3">
          <article className="rounded-2xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-bold text-slate-500">
              النتائج في العرض الحالي
            </p>
            <p className="mt-1 text-2xl font-black text-slate-950">
              {alerts.length}
            </p>
          </article>
          <article className="rounded-2xl border border-red-200 bg-red-50 p-4">
            <p className="text-xs font-bold text-red-700">حرجة</p>
            <p className="mt-1 text-2xl font-black text-red-950">
              {counts.critical}
            </p>
          </article>
          <article className="rounded-2xl border border-orange-200 bg-orange-50 p-4">
            <p className="text-xs font-bold text-orange-700">عالية</p>
            <p className="mt-1 text-2xl font-black text-orange-950">
              {counts.high}
            </p>
          </article>
        </section>

        <nav className="flex flex-wrap gap-2" aria-label="حالة التنبيه">
          {(["OPEN", "ACKNOWLEDGED", "RESOLVED", "ALL"] as const).map(value => (
            <button
              key={value}
              type="button"
              onClick={() => setState(value)}
              className={`rounded-xl border px-4 py-2 text-sm font-bold ${
                state === value
                  ? "border-blue-700 bg-blue-700 text-white"
                  : "border-slate-200 bg-white text-slate-700"
              }`}
            >
              {value === "ALL" ? "الكل" : stateLabels[value]}
            </button>
          ))}
        </nav>

        {list.isLoading ? (
          <div className="grid min-h-48 place-items-center rounded-2xl border border-slate-200 bg-white">
            <Loader2 className="h-7 w-7 animate-spin text-blue-700" />
          </div>
        ) : alerts.length === 0 ? (
          <div className="grid min-h-56 place-items-center rounded-2xl border border-slate-200 bg-white p-6 text-center">
            <div>
              <CheckCircle2 className="mx-auto h-9 w-9 text-blue-700" />
              <h2 className="mt-3 font-black text-slate-950">
                لا توجد بيانات تنبيه في هذا العرض
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                لا ينشئ HRB أرقامًا أو تنبيهات تجريبية عند عدم وجود مصدر حقيقي.
              </p>
            </div>
          </div>
        ) : (
          <section className="space-y-3">
            {alerts.map(alert => (
              <article
                key={alert.alertId}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-2.5 py-1 text-xs font-black ${severityClass(alert.severity)}`}
                      >
                        {severityLabels[alert.severity]}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">
                        {stateLabels[alert.state]}
                      </span>
                      {alert.siteName ? (
                        <span className="text-xs text-slate-500">
                          {alert.siteName}
                        </span>
                      ) : null}
                    </div>
                    <h2 className="mt-3 font-black text-slate-950">
                      {alert.title}
                    </h2>
                    <p className="mt-2 text-sm leading-6 text-slate-700">
                      {alert.detail}
                    </p>
                    <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
                      <Clock3 className="h-3.5 w-3.5" />
                      آخر رصد:{" "}
                      {new Date(alert.lastSeenAt).toLocaleString("ar-SA")}
                    </p>
                  </div>

                  <div className="flex gap-2">
                    {alert.state === "OPEN" ? (
                      <button
                        type="button"
                        onClick={() =>
                          acknowledge.mutate({ alertId: alert.alertId })
                        }
                        disabled={acknowledge.isPending}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-900 disabled:opacity-50"
                      >
                        <Eye className="h-4 w-4" />
                        تم الاطلاع
                      </button>
                    ) : null}
                    {alert.state !== "RESOLVED" ? (
                      <button
                        type="button"
                        onClick={() =>
                          resolve.mutate({ alertId: alert.alertId })
                        }
                        disabled={resolve.isPending}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-slate-950 px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        حل
                      </button>
                    ) : null}
                  </div>
                </div>
              </article>
            ))}
          </section>
        )}

        <footer className="rounded-2xl border border-slate-200 bg-white p-4 text-xs leading-6 text-slate-500">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            لا يتم اعتبار الجهاز متوقفًا ما لم يكن لديه اتصال سابق ثم ينقطع أكثر
            من خمس دقائق. الأجهزة المسجلة دون نبضة فعلية تبقى بحالة غير متحقق
            بدل اختلاق حالة Online.
          </div>
        </footer>
      </div>
    </main>
  );
}
