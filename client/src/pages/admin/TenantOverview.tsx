import { trpc } from "@/lib/trpc";
import { overviewRows } from "@shared/tenant-overview";

const clock = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", {
  timeZone: "Asia/Riyadh", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
});

export default function TenantOverview({ scope }: { scope: string }) {
  const query = trpc.dashboard.tenantOverview.useQuery({ scope }, {
    retry: false, gcTime: 0, refetchOnMount: "always", refetchOnWindowFocus: true,
  });
  const result = query.data;
  const pending = query.isFetching || query.isLoading;
  const metrics = !pending && !query.isError && result?.tenantId === scope
    && result.counts && Number.isFinite(Date.parse(result.generatedAt))
    ? overviewRows(result.counts) : undefined;

  return <section aria-label="مؤشرات المؤسسة" className="rounded-2xl border bg-white p-4 text-slate-950">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-bold">مؤشرات المؤسسة</h2>
      <button type="button" onClick={() => void query.refetch()} disabled={pending}
        className="rounded-lg border px-3 py-2 text-sm text-blue-800">تحديث</button>
    </div>
    {pending ? <p role="status">جارٍ تحميل مؤشرات المؤسسة…</p>
      : query.error?.data?.code === "UNAUTHORIZED" ? <p role="alert">انتهت الجلسة. <a className="underline" href="/login">تسجيل الدخول</a></p>
      : query.error?.data?.code === "FORBIDDEN" ? <p role="alert">لا تملك صلاحية عرض هذه المؤشرات.</p>
      : !metrics || !result ? <p role="alert">تعذّر تحميل المؤشرات. استخدم زر التحديث لإعادة المحاولة.</p>
      : !metrics.length ? <p role="status">لا توجد مؤشرات متاحة ضمن صلاحياتك.</p>
      : <>
        {!metrics.some(metric => metric.count > 0) ? <p role="status">لا توجد سجلات في الأقسام المسموح بعرضها.</p>
          : <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {metrics.map(({label,count}) => <div key={label} className="rounded-xl bg-slate-50 px-3 py-2">
              <dt className="text-sm text-slate-600">{label}</dt>
              <dd className="text-xl font-bold"><bdi>{count.toLocaleString("ar-SA-u-nu-latn")}</bdi></dd>
            </div>)}
          </dl>}
        <p className="mt-3 text-xs text-slate-600">آخر قراءة <time dateTime={result.generatedAt}>{clock.format(new Date(result.generatedAt))}</time> بتوقيت الرياض</p>
      </>}
  </section>;
}
