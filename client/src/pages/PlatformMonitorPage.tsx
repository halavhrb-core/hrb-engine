import { Link } from "react-router-dom";
import { CustomerEntryChecks } from "@/components/CustomerEntryChecks";
import { trpc } from "@/lib/trpc";

export default function PlatformMonitorPage() {
  const status = trpc.platformMonitor.status.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });
  const data = status.data;
  const firstBlocked = data && data.blocked[0];
  const primary = firstBlocked ?? (data && data.active[0]);

  return (
    <main className="mx-auto max-w-3xl space-y-5 p-4 md:p-8" dir="rtl">
      <header>
        <h1 className="text-2xl font-bold">فحص تشغيل مَدار</h1>
        <p className="mt-2 text-sm leading-7 text-muted-foreground">
          يفحص التحديث حالة قاعدة البيانات وطرق الدخول وشروط التجربة، ثم يعيد قراءة سجل الإصدار.
        </p>
      </header>
      <CustomerEntryChecks refreshLabel="تحديث الآن" onRefresh={() => void status.refetch()} />
      <section className="hrb-card space-y-3 p-5 [overflow-wrap:anywhere]" aria-label="سجل الإصدار">
        <h2 className="font-bold">سجل مهام الإصدار</h2>
        {status.isFetching ? (
          <p role="status">جارٍ قراءة سجل المهام…</p>
        ) : status.isError || !data ? (
          <p role="alert">
            {status.error?.data?.code === "FORBIDDEN"
              ? "يتطلب عرض السجل جلسة مالك منصة نشطة."
              : "تعذرت قراءة سجل المهام. يمكنك إعادة المحاولة بزر التحديث."}
          </p>
        ) : (
          <>
            <p className="text-sm leading-7">
              آخر تعديل للسجل{" "}
              {data.ledger_updated_at
                ? <time dateTime={data.ledger_updated_at}>{new Date(data.ledger_updated_at).toLocaleString("ar-SA-u-ca-gregory", {timeZone:"Asia/Riyadh"})} بتوقيت الرياض</time>
                : "غير موثق"}.
              {" "}تتغيّر الأرقام عند تعديل السجل ونشره مع الإصدار.
            </p>
            <p>{data.total} سجلًا، منها {data.flagged} تحمل عوائق مسجلة، وتشمل {data.closed_flagged} مغلقة.</p>
            <p className="text-sm">{data.active.length} قيد المتابعة، منها {data.overlap} ضمن سجلات العوائق.</p>
            {primary?.task_id && (
              <Link className="block font-semibold text-primary underline" to={"/admin/readiness-overview?task=" + encodeURIComponent(primary.task_id)}>
                {firstBlocked ? "أول عائق يحتاج الانتباه في السجل" : "أول مهمة قيد المتابعة"} · <bdi>{primary.task_id}</bdi>
              </Link>
            )}
            <details>
              <summary className="cursor-pointer py-2 font-semibold">كيف تُحسب نسبة اكتمال سجل التنفيذ؟</summary>
              <p className="text-sm leading-7">
                {data.overall_progress_percent === null
                  ? "لا توجد قياسات كافية لحساب متوسط."
                  : <>المتوسط التاريخي {data.overall_progress_percent}٪. يعتمد على التقدم المدوّن أو عدد الخطوات.
                    حُسبت {data.weighted} مهام بوزن الحالة، ودخلت {data.missing} بلا قياس بصفر.
                    لا يعبّر المتوسط عن صحة الخادم أو صلاحية استقبال العملاء.</>}
              </p>
            </details>
          </>
        )}
        <Link to="/admin/readiness-overview" className="inline-block py-2 text-sm font-bold text-primary underline">
          فتح السجل الكامل عند الحاجة
        </Link>
      </section>
    </main>
  );
}
