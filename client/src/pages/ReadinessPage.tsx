import { ledgerArabic } from "@/lib/ledgerArabic";
import { Link, useSearchParams } from "react-router-dom";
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
    COMPLETED: "مكتمل بحسب السجل",
    TESTS_PASS_NOT_DEPLOYED: "نجحت الاختبارات وبقي النشر عند التوثيق",
    PROBE_RECORDED_LOOP_NOT_CLOSED: "تم الفحص وبقي إكمال الربط عند التوثيق",
    "T-001_DRAFT_AND_ISOLATED_TESTS_PASS_T-002_BLOCKED": "اجتازت المسودة الفحص وبقيت مهمة متعطلة",
    FOCUSED_HELPERS_PASS_UI_CANDIDATE_FULL_CI_PENDING: "بانتظار الاختبارات الشاملة",
    RELEASE_CANDIDATE: "بانتظار التحقق من النشر",
    DEPLOYED_VERIFIED: "نُشر وتحقق منه",
    IN_PROGRESS: "قيد التنفيذ",
    VERIFYING: "قيد التحقق",
    BLOCKED: "محجوب",
    BLOCKED_CONNECTOR: "محجوب — موصل",
  };
  return labels[status || ""] || status || "غير محدد";
}

export default function ReadinessPage() {
  const [params] = useSearchParams();
  const taskId = params.get("task")?.trim();
  return (
    <div dir="rtl" className="space-y-6">
      {taskId ? (
        <Link to="/admin/readiness-overview" className="font-bold text-primary underline">
          عرض جميع المهام وفحص الدخول
        </Link>
      ) : <CustomerEntryChecks />}
      <TaskReadiness taskId={taskId} />
    </div>
  );
}

function TaskReadiness({taskId}: {taskId?: string}) {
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
            {overview.error?.data?.code === "FORBIDDEN"
              ? "يتطلب السجل جلسة مالك منصة نشطة. لا تمنح إدارة مؤسسة صلاحية قراءة السجل."
              : "لم تصل بيانات السجل. يمكنك إعادة المحاولة أو استخدام فحص الدخول المستقل."}
          </p>
          <button className="mt-3 underline" type="button" onClick={() => void overview.refetch()} disabled={overview.isFetching}>إعادة قراءة السجل</button>
        </div>
      
    );
  }

  const data = overview.data;
  const tasks = taskId ? overview.data.tasks.filter(t => t.task_id === taskId) : overview.data.tasks;
  const completed = tasks.filter(task => task.closed).length;
  const blocked = data.flagged;
  const verifying = data.active;
  const withEvidence = tasks.filter(task => task.evidence_links.length > 0).length;
  if (taskId && !tasks.length) {
    return <p role="alert">لم نعثر على هذه المهمة في سجل الإصدار الحالي.</p>;
  }
  return (
    
      <div className="space-y-6" dir="rtl">
        {!taskId && <>
        <header>
          <div className="flex items-center gap-2">
            <FileCheck2 className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-bold text-foreground">سجل مهام الإصدار</h1>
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
            <div className="text-xs text-muted-foreground">مهام مغلقة</div>
          </div>
          <div className="hrb-card p-4">
            <Clock3 className="mb-2 h-5 w-5 text-sky-400" />
            <div className="text-2xl font-bold">{verifying}</div>
            <div className="text-xs text-muted-foreground">مهام قيد المتابعة</div>
          </div>
          <div className="hrb-card p-4">
            <AlertTriangle className="mb-2 h-5 w-5 text-red-400" />
            <div className="text-2xl font-bold">{blocked}</div>
            <div className="text-xs text-muted-foreground">سجلات تحمل عوائق</div>
          </div>
          <div className="hrb-card p-4">
            <FileCheck2 className="mb-2 h-5 w-5 text-primary" />
            <div className="text-2xl font-bold">{withEvidence}/{tasks.length}</div>
            <div className="text-xs text-muted-foreground">مهام لها مراجع أدلة</div>
          </div>
        </section>

        <section className="hrb-card p-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-semibold text-foreground">متوسط إنجاز المهام</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                آخر تعديل للسجل {data.ledger_updated_at ? <bdi>{data.ledger_updated_at}</bdi> : "غير موثق"}
              </p>
            </div>
            <strong>{data.overall_progress_percent === null ? "غير مقاس" : data.overall_progress_percent + "٪"}</strong>
          </div>
          <p className="mt-3 text-sm leading-7">
            يشمل المتوسط {data.total} سجلًا. يُحسب {data.missing} منها بصفر لغياب قياس، ويُقدّر {data.weighted} بحسب الحالة.
            ضمن السجلات التي تحمل عوائق، هناك {data.overlap} قيد المتابعة و{data.closed_flagged} مغلقة. لا تجمع العدادات.
          </p>
          <button type="button" disabled={overview.isFetching} onClick={() => void overview.refetch()}
            className="mt-3 min-h-11 font-bold text-primary underline">
            {overview.isFetching ? "جارٍ قراءة السجل…" : "إعادة قراءة السجل"}
          </button>
        </section>
        </>}

        <section className="space-y-3">
          <h2 className="font-semibold text-foreground">{taskId ? "تفاصيل المهمة" : "المهام والحواجز والأدلة"}</h2>
          {tasks.length === 0 ? (
            <div className="hrb-card p-6 text-sm text-muted-foreground">لا توجد مهام في سجل التنفيذ؛ لا يمكن إصدار ادعاء جاهزية.</div>
          ) : tasks.map((task, index) => (
            <article key={task.task_id + ":" + index} className="hrb-card min-w-0 p-5 [overflow-wrap:anywhere]">
              <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`rounded-full border px-2.5 py-1 text-xs ${statusClass(String(task.status || ""))}`}>
                      {statusLabel(String(task.status || ""))}
                    </span>
                    <code className="text-xs text-muted-foreground">{String(task.task_id)}</code>
                  </div>
                  <h3 dir="auto" className="mt-3 font-medium text-foreground">{ledgerArabic(task.objective)}</h3>
                  <p className="mt-1 text-xs text-muted-foreground">المنفذ: {String(task.assigned_executor || "غير محدد")}</p>
                </div>
                <div className="shrink-0 text-left md:text-right">
                  {task.progress_source === "missing" ? "غير مقاس" : (
                    <>
                      <span className="text-xl font-bold text-primary">{task.progress_percent}٪</span>
                      <div className="text-xs text-muted-foreground">
                        {task.progress_source === "steps" ? "بحسب الخطوات" : task.progress_source === "status" ? "تقدير بحسب الحالة" : "تقدم مسجل"}
                      </div>
                    </>
                  )}
                </div>
              </div>

              {task.flagged && task.progress_percent === 100 && (
                <p className="mt-2 text-sm">اكتملت الخطوات المدوّنة. لا يثبت ذلك نشرها أو زوال العائق.</p>
              )}
              {task.progress_source !== "missing" && <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-secondary">
                <div className="h-full rounded-full bg-primary/80" style={{ width: `${task.progress_percent}%` }} />
              </div>}
              {task.updated_at && <p className="mt-2 text-xs text-muted-foreground">تاريخ السجل <bdi>{new Date(task.updated_at).toLocaleDateString("ar-SA-u-ca-gregory", {timeZone:"Asia/Riyadh"})}</bdi></p>}

              {(task.blockers?.length ?? 0) > 0 && (
                <div className="mt-4 rounded-xl border border-red-500/20 bg-red-500/5 p-3">
                  <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-red-400">
                    <AlertTriangle className="h-4 w-4" /> العوائق وقت التوثيق
                  </div>
                  <ul className="space-y-1 text-xs leading-6 text-muted-foreground">
                    {task.blockers?.map((blocker, index) => <li key={index}>• {ledgerArabic(blocker)}</li>)}
                  </ul>
                </div>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                {(task.evidence_links ?? []).slice(0, 4).map((href, index) => (
                  /^https:\/\//i.test(href) ? <a
                    key={`${href}-${index}`}
                    href={String(href)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1.5 text-xs text-primary hover:bg-primary/5"
                  >
                    دليل {index + 1} <ExternalLink className="h-3 w-3" />
                  </a> : <code key={index} dir="ltr" className="text-xs">{href}</code>
                ))}
                {(task.evidence_links?.length ?? 0) === 0 && (
                  <span className="text-xs text-amber-400">لا توجد مراجع أدلة مسجلة لهذه المهمة</span>
                )}
              </div>
            </article>
          ))}
        </section>
      </div>
    
  );
}
