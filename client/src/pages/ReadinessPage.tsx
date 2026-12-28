import { CustomerEntryChecks } from "@/components/CustomerEntryChecks";
import { trpc } from "@/lib/trpc";
import { AlertTriangle, CheckCircle2, Clock3, ExternalLink, FileCheck2, Loader2, ShieldAlert } from "lucide-react";

function statusClass(status?: string) {
  if (status === "COMPLETED") return "bg-emerald-500/10 text-emerald-400 border-emerald-500/20";
  if (status === "IN_PROGRESS" || status === "VERIFYING") return "bg-sky-500/10 text-sky-400 border-sky-500/20";
  if (status?.startsWith("BLOCKED")) return "bg-red-500/10 text-red-400 border-red-500/20";
  return "bg-amber-500/10 text-amber-400 border-amber-500/20";
}

function statusLabel(status?: string) {
  const labels: Record<string, string> = {
    COMPLETED: "مكتمل بالدليل",
    RELEASE_CANDIDATE: "بانتظار التحقق من النشر",
    DEPLOYED_VERIFIED: "نُشر وتحقق منه",
    IN_PROGRESS: "قيد التنفيذ",
    VERIFYING: "قيد التحقق",
    BLOCKED: "محجوب",
    BLOCKED_CONNECTOR: "محجوب — موصل",
  };
  return labels[status || ""] || status || "غير محدد";
}

type ObserverTask = {
  task_id?: unknown;
  objective?: unknown;
  assigned_executor?: unknown;
  status?: unknown;
  progress_percent: number;
  blockers?: unknown[];
  evidence_links?: unknown[];
};

export default function ReadinessPage() {
  return <div className="space-y-6"><CustomerEntryChecks /><TaskReadiness /></div>;
}

function TaskReadiness() {
  const overview = trpc.platformObserver.overview.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });

  if (overview.isLoading) {
    return (
      
        <main className="min-h-[55vh] flex items-center justify-center" dir="rtl">
          <div className="flex items-center gap-3 text-muted-foreground" role="status">
            <Loader2 className="h-5 w-5 animate-spin" />
            جاري قراءة سجل التنفيذ والأدلة...
          </div>
        </main>
      
    );
  }

  if (overview.error || !overview.data) {
    return (
      
        <div className="hrb-card p-6" dir="rtl">
          <div className="flex items-center gap-3 text-red-400">
            <ShieldAlert className="h-5 w-5" />
            <h1 className="font-bold">تعذر عرض تقدم المهام</h1>
          </div>
          <p className="mt-3 text-sm text-muted-foreground">
            تعذرت قراءة سجل المهام. يظل فحص دخول العميل أعلاه مستقلًا عن السجل.
          </p>
          <button className="mt-3 underline" type="button" onClick={() => void overview.refetch()} disabled={overview.isFetching}>إعادة قراءة السجل</button>
        </div>
      
    );
  }

  const tasks = (overview.data.tasks ?? []) as ObserverTask[];
  const completed = tasks.filter(task => task.status === "COMPLETED").length;
  const blocked = tasks.filter(task => String(task.status || "").startsWith("BLOCKED")).length;
  const verifying = tasks.filter(task => task.status === "VERIFYING" || task.status === "IN_PROGRESS").length;
  const withEvidence = tasks.filter(task => (task.evidence_links?.length ?? 0) > 0).length;

  return (
    
      <div className="space-y-6" dir="rtl">
        <header>
          <div className="flex items-center gap-2">
            <FileCheck2 className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-bold text-foreground">الجاهزية المبنية على الأدلة</h1>
          </div>
          <p className="mt-2 max-w-3xl text-sm leading-7 text-muted-foreground">
            هذه الشاشة تقرأ سجل التنفيذ الفعلي. لا تعتبر وجود واجهة أو اسم خدمة أو نسبة ثابتة دليلاً على الجاهزية الإنتاجية.
            متوسط الإنجاز أدناه هو تقدم مهام السجل فقط، وليس تصريح إطلاق أو قبول بيانات حقيقية.
          </p>
        </header>

        <section className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="ملخص سجل التنفيذ">
          <div className="hrb-card p-4">
            <CheckCircle2 className="mb-2 h-5 w-5 text-emerald-400" />
            <div className="text-2xl font-bold">{completed}</div>
            <div className="text-xs text-muted-foreground">مهام مكتملة</div>
          </div>
          <div className="hrb-card p-4">
            <Clock3 className="mb-2 h-5 w-5 text-sky-400" />
            <div className="text-2xl font-bold">{verifying}</div>
            <div className="text-xs text-muted-foreground">تنفيذ / تحقق</div>
          </div>
          <div className="hrb-card p-4">
            <AlertTriangle className="mb-2 h-5 w-5 text-red-400" />
            <div className="text-2xl font-bold">{blocked}</div>
            <div className="text-xs text-muted-foreground">مهام محجوبة</div>
          </div>
          <div className="hrb-card p-4">
            <FileCheck2 className="mb-2 h-5 w-5 text-primary" />
            <div className="text-2xl font-bold">{withEvidence}/{tasks.length}</div>
            <div className="text-xs text-muted-foreground">مهام لها روابط أدلة</div>
          </div>
        </section>

        <section className="hrb-card p-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-semibold text-foreground">متوسط إنجاز المهام</h2>
              <p className="mt-1 text-xs text-muted-foreground">آخر قراءة: {new Date(overview.data.generated_at).toLocaleString("ar-SA")}</p>
            </div>
            <div className="text-2xl font-bold text-primary">{overview.data.overall_progress_percent}%</div>
          </div>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-secondary">
            <div className="h-full rounded-full bg-primary" style={{ width: `${overview.data.overall_progress_percent}%` }} />
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="font-semibold text-foreground">المهام والحواجز والأدلة</h2>
          {tasks.length === 0 ? (
            <div className="hrb-card p-6 text-sm text-muted-foreground">لا توجد مهام في سجل التنفيذ؛ لا يمكن إصدار ادعاء جاهزية.</div>
          ) : tasks.map(task => (
            <article key={String(task.task_id)} className="hrb-card p-5">
              <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full border px-2.5 py-1 text-xs ${statusClass(String(task.status || ""))}`}>
                      {statusLabel(String(task.status || ""))}
                    </span>
                    <code className="text-xs text-muted-foreground">{String(task.task_id)}</code>
                  </div>
                  <h3 className="mt-3 font-medium text-foreground">{String(task.objective || "مهمة بلا وصف")}</h3>
                  <p className="mt-1 text-xs text-muted-foreground">المنفذ: {String(task.assigned_executor || "غير محدد")}</p>
                </div>
                <div className="shrink-0 text-left md:text-right">
                  <span className="text-xl font-bold text-primary">{task.progress_percent}%</span>
                  <div className="text-xs text-muted-foreground">تقدم مسجل</div>
                </div>
              </div>

              <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-secondary">
                <div className="h-full rounded-full bg-primary/80" style={{ width: `${task.progress_percent}%` }} />
              </div>

              {(task.blockers?.length ?? 0) > 0 && (
                <div className="mt-4 rounded-xl border border-red-500/20 bg-red-500/5 p-3">
                  <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-red-400">
                    <AlertTriangle className="h-4 w-4" /> الحواجز المسجلة
                  </div>
                  <ul className="space-y-1 text-xs leading-6 text-muted-foreground">
                    {task.blockers?.map((blocker, index) => <li key={index}>• {String(blocker)}</li>)}
                  </ul>
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                {(task.evidence_links ?? []).slice(0, 4).map((href, index) => (
                  <a
                    key={`${href}-${index}`}
                    href={String(href)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs text-primary hover:bg-primary/5"
                  >
                    دليل {index + 1} <ExternalLink className="h-3 w-3" />
                  </a>
                ))}
                {(task.evidence_links?.length ?? 0) === 0 && (
                  <span className="text-xs text-amber-400">لا توجد روابط أدلة مسجلة لهذه المهمة</span>
                )}
              </div>
            </article>
          ))}
        </section>
      </div>
    
  );
}
