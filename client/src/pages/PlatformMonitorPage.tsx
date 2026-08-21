import { useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { Activity, AlertTriangle, Bot, CheckCircle2, RefreshCw, Send, Bug } from "lucide-react";

const statusLabel: Record<string, string> = {
  RUNNING: "قيد التنفيذ", IN_PROGRESS: "قيد التنفيذ", VERIFYING: "قيد التحقق",
  WAITING_EXTERNAL: "انتظار خارجي", COMPLETED: "مكتمل", BLOCKED: "متوقف",
  NOT_STARTED: "لم يبدأ", FAILED: "فشل",
};

export default function PlatformMonitorPage() {
  const [question, setQuestion] = useState("");
  const status = trpc.platformMonitor.status.useQuery(undefined, { refetchInterval: 60_000 });
  const ask = trpc.platformMonitor.ask.useMutation();
  const structural = trpc.platformObserver.inspect.useMutation();
  const liveReadiness = trpc.platformMonitor.liveReadiness.useMutation();
  const microsoft = trpc.msOAuth.status.useQuery();

  const submit = () => {
    const value = question.trim();
    if (value.length < 3 || ask.isPending) return;
    ask.mutate({ question: value });
  };

  const data = status.data;
  return (
    <div className="min-h-screen bg-background p-4 sm:p-6" dir="rtl">
      <div className="mx-auto max-w-7xl space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold"><Bot className="text-primary" /> مراقب HRB</h1>
            <p className="mt-1 text-sm text-muted-foreground">حالة مثبتة من سجل التنفيذ المركزي — بلا نسب أو نتائج تخمينية</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/settings/microsoft-oauth" className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-bold text-white">إعداد Microsoft</Link>
            <button
              onClick={() => liveReadiness.mutate()}
              disabled={liveReadiness.isPending}
              className="flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-bold text-white disabled:opacity-50"
            >
              <Activity size={16} className={liveReadiness.isPending ? "animate-pulse" : ""} />
              {liveReadiness.isPending ? "جاري الفحص الآمن…" : "فحص HRB705 الآن"}
            </button>
            <button onClick={() => status.refetch()} className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm">
              <RefreshCw size={16} className={status.isFetching ? "animate-spin" : ""} /> تحديث
            </button>
          </div>
        </header>

        {status.error && <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-red-400">تعذر قراءة سجل المنصة: {status.error.message}</div>}

        <section className="rounded-2xl border bg-card p-5">
          <h2 className="font-bold">إيصال فحص HRB705</h2>
          <p className="mt-1 text-sm text-muted-foreground">عملية قراءة فقط: لا نشر، لا ترحيل، لا تعديل قاعدة بيانات، ولا عرض بيانات عملاء أو مفاتيح.</p>
          {liveReadiness.error && <p className="mt-3 text-sm text-red-500">تعذر إكمال الفحص: {liveReadiness.error.message}</p>}
          {liveReadiness.data && (
            <pre className="mt-4 whitespace-pre-wrap rounded-xl bg-secondary/50 p-4 text-xs leading-6 text-foreground" dir="ltr">
{`HRB705_SSH=${liveReadiness.data.HRB705_SSH}
POSTGRES_RUNNING=${liveReadiness.data.POSTGRES_RUNNING}
DB_CONNECTION=${liveReadiness.data.DB_CONNECTION}
DB_TABLES=${liveReadiness.data.DB_TABLES ?? "N/A"}
INGESTION_TABLES_PRESENT=${liveReadiness.data.INGESTION_TABLES_PRESENT}
INTAKE_BATCHES_COUNT=${liveReadiness.data.INTAKE_BATCHES_COUNT ?? "N/A"}
STAGING_ROWS_COUNT=${liveReadiness.data.STAGING_ROWS_COUNT ?? "N/A"}
RECONCILIATION_COUNT=${liveReadiness.data.RECONCILIATION_COUNT ?? "N/A"}
TENANT_ISOLATION_CHECK=${liveReadiness.data.TENANT_ISOLATION_CHECK}
API_SMOKE=${liveReadiness.data.API_SMOKE}
LIVE_SYNC=${liveReadiness.data.LIVE_SYNC}
ERROR_SUMMARY=${liveReadiness.data.ERROR_SUMMARY}`}
            </pre>
          )}
        </section>

        <section className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border bg-card p-5">
            <p className="text-sm text-muted-foreground">الإنجاز المسجل</p>
            <p className="mt-2 text-4xl font-bold text-primary">{data?.overall_progress_percent ?? "—"}%</p>
            <p className="mt-2 text-xs text-muted-foreground">{data?.data_source ?? "جاري التحميل"}</p>
          </div>
          <div className="rounded-2xl border bg-card p-5">
            <p className="text-sm text-muted-foreground">مهام نشطة</p>
            <p className="mt-2 text-4xl font-bold">{data?.active.length ?? "—"}</p>
            <Activity className="mt-2 text-amber-500" />
          </div>
          <div className="rounded-2xl border bg-card p-5">
            <p className="text-sm text-muted-foreground">عوائق مسجلة</p>
            <p className="mt-2 text-4xl font-bold">{data?.blocked.length ?? "—"}</p>
            <AlertTriangle className="mt-2 text-red-500" />
          </div>
        </section>

        <section className="rounded-2xl border bg-card p-5">
          <h2 className="font-bold">اسأل مراقب المنصة</h2>
          <p className="mt-1 text-sm text-muted-foreground">مثال: افحص المحاسبة — افحص الإعدادات — ماذا ينقص؟ — من يعمل الآن؟</p>
          <div className="mt-4 flex gap-2">
            <input
              value={question}
              onChange={event => setQuestion(event.target.value)}
              onKeyDown={event => event.key === "Enter" && submit()}
              className="min-w-0 flex-1 rounded-xl border bg-background px-4 py-3 outline-none focus:ring-2 focus:ring-primary"
              placeholder="اكتب طلب الفحص..."
            />
            <button onClick={submit} disabled={ask.isPending} className="rounded-xl bg-primary px-4 text-primary-foreground disabled:opacity-50">
              <Send size={18} />
            </button>
          </div>
          {ask.data && (
            <div className="mt-4 rounded-xl bg-secondary/40 p-4">
              <div className="flex items-center justify-between gap-3">
                <p className="font-semibold">{ask.data.summary}</p>
                <span className="rounded-full bg-primary/10 px-3 py-1 font-bold text-primary">{ask.data.progress_percent}%</span>
              </div>
              <div className="mt-3 space-y-3">
                {ask.data.findings.map(item => (
                  <div key={item.task_id} className="rounded-lg border bg-background p-3 text-sm">
                    <p className="font-semibold">{item.task_id} — {item.objective}</p>
                    <p className="mt-1 text-muted-foreground">الحالة: {statusLabel[item.status] ?? item.status} · المنفذ: {item.executor}</p>
                    {item.blockers.length > 0 && <p className="mt-2 text-red-400">العائق: {item.blockers.join("؛ ")}</p>}
                    {item.remaining.length > 0 && <p className="mt-2">المتبقي: {item.remaining.join("؛ ")}</p>}
                  </div>
                ))}
              </div>
              <p className="mt-3 text-xs text-muted-foreground">{ask.data.limitation}</p>
            </div>
          )}
        </section>

        <section className="rounded-2xl border bg-card p-5">
          <h2 className="font-bold">فحص الترابط الفعلي</h2>
          <p className="mt-1 text-sm text-muted-foreground">يفحص ملفات الواجهة وAPI وقاعدة البيانات والاختبارات بدل الاعتماد على النسبة المسجلة فقط.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {([["accounting","افحص المحاسبة"],["settings","افحص الإعدادات"],["microsoft","افحص Microsoft"],["ai","افحص الذكاء والمساعدين"],["voice","افحص التسجيل الصوتي"],["media","افحص الصور والتخزين"],["deployment","قارن GitHub والرابط وHRB705"],["all","تقرير كامل للمنصة"]] as const).map(([scope,label]) => (
              <button key={scope} onClick={() => structural.mutate({ scope })} className="rounded-lg border px-3 py-2 text-sm">{label}</button>
            ))}
          </div>
          {microsoft.data && <p className={`mt-4 text-sm ${microsoft.data.configured && microsoft.data.enabled ? "text-green-500" : "text-amber-500"}`}>Microsoft: {microsoft.data.configured && microsoft.data.enabled ? "مهيأ ومفعّل" : "غير مكتمل أو غير مفعّل"}</p>}
          {structural.isPending && <p className="mt-4 text-sm">جاري فحص المصدر الفعلي…</p>}
          {structural.error && <p className="mt-4 text-sm text-red-400">{structural.error.message}</p>}
          {structural.data && <div className="mt-4 rounded-xl bg-secondary/40 p-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">الجاهزية المثبتة: {structural.data.readiness}% · الملفات: {structural.data.counts.matched} · الواجهة: {structural.data.counts.ui} · API: {structural.data.counts.api} · قاعدة البيانات: {structural.data.counts.database} · التخزين: {structural.data.counts.persistence} · الاختبارات: {structural.data.counts.tests}</p><a href={`https://github.com/halavhrb-core/hrb-engine/issues/new?title=${encodeURIComponent(`HRB Monitor: ${structural.data.scope}`)}&body=${encodeURIComponent(structural.data.findings.join("\n"))}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 rounded-lg bg-red-600 px-3 py-2 text-xs font-bold text-white"><Bug size={14}/> إرسال الخطأ</a></div>
            {structural.data.deployment && <p className="mt-2 text-xs text-muted-foreground">GitHub SHA: {structural.data.deployment.github_sha ?? "غير متاح"} · HRB705/الرابط SHA: {structural.data.deployment.runtime_sha ?? "غير متاح"} · المطابقة: {structural.data.deployment.aligned ? "مطابق" : "غير مثبت"}</p>}{structural.data.findings.length ? <ul className="mt-3 space-y-1 text-amber-500">{structural.data.findings.map(item => <li key={item}>• {item}</li>)}</ul> : <p className="mt-3 text-green-500">لم يكتشف الفحص الهيكلي نقصًا مباشرًا.</p>}
          </div>}
        </section>

        <section className="rounded-2xl border bg-card p-5">
          <h2 className="font-bold">سجل التنفيذ</h2>
          <div className="mt-4 space-y-3">
            {data?.tasks.map(task => (
              <article key={task.task_id} className="rounded-xl border p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{task.objective}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{task.task_id} · {task.assigned_executor ?? "غير مسند"}</p>
                  </div>
                  <span className="flex items-center gap-1 rounded-full bg-secondary px-3 py-1 text-xs">
                    {task.status === "COMPLETED" ? <CheckCircle2 size={13} className="text-green-500" /> : <Activity size={13} className="text-amber-500" />}
                    {statusLabel[task.status] ?? task.status} · {task.progress_percent}%
                  </span>
                </div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-secondary">
                  <div className="h-full bg-primary" style={{ width: `${task.progress_percent}%` }} />
                </div>
                {(task.blockers?.length ?? 0) > 0 && <p className="mt-3 text-sm text-red-400">العائق: {task.blockers!.join("؛ ")}</p>}
              </article>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
