import { useNavigate } from "react-router-dom";
import { trpc } from "@/lib/trpc";
export function InstitutionOperations({ enabled }: { enabled: boolean }) {
  const nav = useNavigate();
  const access=trpc.modules.current.useQuery();
  const timeline=trpc.siteOperations.timeline.useQuery(undefined,{enabled:enabled && access.data?.access.role==="admin",retry:1});
  const actionNames:Record<string,string>={SITE_CREATED:"إضافة موقع",SITE_UPDATED:"تحديث موقع",DEVICE_REGISTERED:"تسجيل جهاز",DEVICE_ARCHIVED:"أرشفة جهاز"};
  const data = trpc.siteOperations.overview.useQuery(undefined, {
    enabled,
    retry: 1,
    refetchInterval: 30000,
  });
  if (!enabled) return null;
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-bold">التشغيل اليومي</h2>
      {data.isLoading ? <p>جارٍ قراءة بيانات المؤسسة…</p> : null}
      {data.isError ? (
        <p role="alert">تعذر تحديث بيانات التشغيل: {data.error.message}</p>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {data.data?.metrics.map(m => (
          <button
            key={m.key}
            onClick={() => nav(m.path)}
            className="rounded-xl border bg-white p-4 text-right"
          >
            <span className="block font-bold">{m.label}</span>
            <span className="mt-2 block">
              {m.state === "UNAVAILABLE"
                ? "تعذر التحقق"
                : m.state === "EMPTY"
                  ? "لا توجد بيانات حتى الآن"
                  : m.value}
            </span>
          </button>
        ))}
      </div>
      <p className="text-xs text-slate-500">
        {data.data
          ? "تحديث: " +
            new Date(data.data.refreshedAt).toLocaleString("ar-SA", {
              timeZone: "Asia/Riyadh",
            })
          : ""}
      </p>
    {timeline.data?.length ? <div className="rounded-xl border bg-white p-4"><h3 className="font-bold">سجل النشاط</h3>{timeline.data.map((event,i)=><p key={i} className="mt-2 text-sm">{actionNames[event.action]??event.action} · {new Date(event.createdAt).toLocaleString("ar-SA",{timeZone:"Asia/Riyadh"})}</p>)}</div>:null}
    </section>
  );
}
