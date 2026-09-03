import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  FileText,
  Layers,
  RefreshCw,
  Shield,
  ShieldAlert,
} from "lucide-react";
import { trpc } from "@/lib/trpc";

function formatArabicNumber(value: number): string {
  return new Intl.NumberFormat("ar-SA").format(value);
}

function ProcedureError({ title, message }: { title: string; message: string }) {
  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50 p-4" dir="rtl">
      <div className="flex items-start gap-3">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        <div className="min-w-0">
          <p className="font-semibold text-amber-900">{title}</p>
          <p className="mt-1 break-words text-sm text-amber-800">{message}</p>
        </div>
      </div>
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-500">{label}</p>
          <p className="mt-2 text-3xl font-black tabular-nums text-slate-900">{value}</p>
          {hint ? <p className="mt-1 text-xs leading-5 text-slate-500">{hint}</p> : null}
        </div>
        <div className="rounded-xl bg-slate-950 p-3 text-white">
          <Icon className="h-6 w-6" />
        </div>
      </div>
    </div>
  );
}

const ownerLinks = [
  {
    to: "/command",
    label: "مركز القيادة السيادي",
    method: "متابعة حالة المنصة والقرارات من مستوى المالك فقط.",
    result: "صورة موحدة عن حالة المنصة دون فتح تشغيل أي مؤسسة.",
  },
  {
    to: "/admin/modules",
    label: "القطاعات والحزم",
    method: "اختر المؤسسة صراحةً ثم عدّل خدماتها ضمن نطاقها فقط.",
    result: "لا ينتقل أي تفعيل أو تعديل إلى مؤسسة أخرى.",
  },
  {
    to: "/admin/subscription-control",
    label: "الاشتراكات",
    method: "راجع الاشتراك والخدمات المرتبطة قبل اعتماد التغيير.",
    result: "حالة اشتراك واضحة ومثبتة لكل مؤسسة.",
  },
  {
    to: "/admin/platform-monitor",
    label: "مراقبة المنصة",
    method: "اقرأ حالة التشغيل والعوائق والأدلة من المصدر الرسمي.",
    result: "تمييز واضح بين ما يعمل وما يحتاج إصلاحاً.",
  },
  {
    to: "/admin/readiness-overview",
    label: "جاهزية المنصة",
    method: "راجع بوابات الجاهزية قبل أي تغيير حساس.",
    result: "منع اعتماد حالة غير مثبتة.",
  },
  {
    to: "/admin/source-manager",
    label: "المصادر والإصدارات",
    method: "راجع المصدر والإصدار والدليل المرتبط بكل تغيير.",
    result: "مصدر حقيقة واحد دون مسار أو بناء موازٍ.",
  },
  {
    to: "/admin/activity-log",
    label: "سجل نشاط المنصة",
    method: "تتبع التغييرات والقرارات حسب الوقت والنطاق.",
    result: "سلسلة مراجعة واضحة لأي تغيير مهم.",
  },
] as const;

export default function PlatformOwner() {
  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(null);

  const tenantsQuery = trpc.modules.listTenants.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });
  const monitorQuery = trpc.platformMonitor.status.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });
  const sessionQuery = trpc.modules.current.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });

  const tenants = tenantsQuery.data ?? [];
  const totals = useMemo(() => {
    const active = tenants.filter(tenant => tenant.status === "active").length;
    const moduleCount = tenants.reduce((sum, tenant) => sum + tenant.enabledModules.length, 0);
    return {
      active,
      suspended: tenants.length - active,
      moduleCount,
    };
  }, [tenants]);

  const configQuery = trpc.modules.tenantConfig.useQuery(
    { tenantId: selectedTenantId ?? "" },
    { enabled: Boolean(selectedTenantId), retry: false },
  );

  const ownerScope = sessionQuery.data?.access.isPlatformOwner === true
    && sessionQuery.data?.access.shell === "PLATFORM_OWNER";

  return (
    <div className="min-h-screen bg-slate-50" dir="rtl">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 md:px-6">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-slate-950 p-2.5 text-white">
              <Shield className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-bold text-blue-700">خاص بمالك المنصة</p>
              <h1 className="text-xl font-black text-slate-950">إدارة المنصة</h1>
              <p className="mt-1 text-sm text-slate-500">المؤسسات والحزم والجاهزية من نطاق المالك، لا من داخل تطبيق مؤسسة.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to="/command"
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
            >
              مركز القيادة
            </Link>
            <button
              type="button"
              onClick={() => {
                void tenantsQuery.refetch();
                void monitorQuery.refetch();
                void sessionQuery.refetch();
              }}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-4 py-2 text-sm font-bold text-white"
            >
              <RefreshCw className={`h-4 w-4 ${tenantsQuery.isFetching || monitorQuery.isFetching || sessionQuery.isFetching ? "animate-spin" : ""}`} />
              تحديث
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 md:px-6">
        <section className={`rounded-2xl border p-4 ${ownerScope ? "border-emerald-200 bg-emerald-50" : "border-rose-200 bg-rose-50"}`}>
          <div className="flex items-start gap-3">
            {ownerScope ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
            ) : (
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" />
            )}
            <div>
              <p className={`font-black ${ownerScope ? "text-emerald-950" : "text-rose-950"}`}>
                {ownerScope ? "جلسة مالك المنصة مثبتة" : "لم تثبت جلسة مالك المنصة"}
              </p>
              <p className={`mt-1 text-sm leading-6 ${ownerScope ? "text-emerald-800" : "text-rose-800"}`}>
                {ownerScope
                  ? "لا توجد مؤسسة عميل محددة في هذه الجلسة. اختيار مؤسسة أدناه للعرض والإدارة لا يحوّل جلسة المالك إلى جلسة مستأجر."
                  : "تم إيقاف عرض بيانات المالك احترازياً. مدير المؤسسة أو المستخدم العادي لا يكفي للوصول إلى هذه الصفحة."}
              </p>
            </div>
          </div>
        </section>

        {sessionQuery.isError ? (
          <ProcedureError
            title="تعذر التحقق من نطاق الجلسة"
            message={sessionQuery.error.message}
          />
        ) : null}

        {tenantsQuery.isError ? (
          <ProcedureError
            title="إدارة المؤسسات غير متاحة لهذا الحساب"
            message={tenantsQuery.error.message}
          />
        ) : null}

        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            icon={Building2}
            label="المؤسسات المسجلة"
            value={tenantsQuery.isLoading ? "…" : formatArabicNumber(tenants.length)}
            hint="من السجل الرسمي للمنصة"
          />
          <StatCard
            icon={CheckCircle2}
            label="المؤسسات النشطة"
            value={tenantsQuery.isLoading ? "…" : formatArabicNumber(totals.active)}
            hint={`${formatArabicNumber(totals.suspended)} موقوفة`}
          />
          <StatCard
            icon={Layers}
            label="الخدمات المفعلة"
            value={tenantsQuery.isLoading ? "…" : formatArabicNumber(totals.moduleCount)}
            hint="المجموع عبر المؤسسات"
          />
          <StatCard
            icon={Activity}
            label="تقدم الجاهزية"
            value={monitorQuery.isLoading || monitorQuery.isError ? "—" : `${formatArabicNumber(monitorQuery.data?.overall_progress_percent ?? 0)}٪`}
            hint="لا تعرض نسبة عند تعذر القياس"
          />
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="font-black text-slate-950">المؤسسات المسجلة</h2>
              <p className="mt-1 text-xs text-slate-500">اختيار مؤسسة هنا للإدارة من مستوى المنصة فقط.</p>
            </div>
            <span className="text-sm font-bold text-slate-500">{tenantsQuery.isError ? "—" : formatArabicNumber(tenants.length)}</span>
          </div>

          {tenantsQuery.isLoading ? (
            <div className="p-8 text-center text-sm text-slate-500">جارٍ التحميل…</div>
          ) : tenants.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">لا توجد مؤسسات مسجلة.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-right text-sm">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-5 py-3 font-bold">المؤسسة</th>
                    <th className="px-5 py-3 font-bold">المعرّف</th>
                    <th className="px-5 py-3 font-bold">الخطة</th>
                    <th className="px-5 py-3 font-bold">الحالة</th>
                    <th className="px-5 py-3 font-bold">الخدمات</th>
                    <th className="px-5 py-3"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {tenants.map(tenant => (
                    <tr key={tenant.id}>
                      <td className="px-5 py-3 font-bold text-slate-950">{tenant.name}</td>
                      <td className="px-5 py-3 text-xs text-slate-600">{tenant.id}</td>
                      <td className="px-5 py-3 text-slate-700">{tenant.plan}</td>
                      <td className="px-5 py-3">
                        <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${tenant.status === "active" ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>
                          {tenant.status === "active" ? "نشطة" : "موقوفة"}
                        </span>
                      </td>
                      <td className="px-5 py-3 font-bold text-slate-700">{formatArabicNumber(tenant.enabledModules.length)}</td>
                      <td className="px-5 py-3">
                        <button
                          type="button"
                          onClick={() => setSelectedTenantId(current => current === tenant.id ? null : tenant.id)}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                        >
                          {selectedTenantId === tenant.id ? "إغلاق" : "إدارة"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {selectedTenantId ? (
          <section className="rounded-2xl border border-blue-200 bg-blue-50 p-5">
            <h3 className="font-black text-blue-950">نطاق المؤسسة المختارة</h3>
            <p className="mt-1 text-xs leading-5 text-blue-800">هذا عرض إداري من مستوى المالك. لا يتم فتح شاشة تشغيل المؤسسة ولا إنشاء جلسة مستأجر.</p>
            {configQuery.isLoading ? (
              <p className="mt-4 text-sm text-blue-800">جارٍ قراءة الخدمات…</p>
            ) : configQuery.isError ? (
              <div className="mt-4"><ProcedureError title="تعذر قراءة إعداد المؤسسة" message={configQuery.error.message} /></div>
            ) : configQuery.data ? (
              <div className="mt-4 flex flex-wrap gap-2">
                {configQuery.data.enabledModules.map(code => (
                  <span key={code} className="rounded-full bg-white px-3 py-1 text-xs font-bold text-blue-800 shadow-sm">
                    {configQuery.data.catalog.find(item => item.id === code)?.labelAr ?? code}
                  </span>
                ))}
              </div>
            ) : null}
          </section>
        ) : null}

        <section>
          <div className="mb-3">
            <h2 className="font-black text-slate-950">أعمال مالك المنصة</h2>
            <p className="mt-1 text-xs text-slate-500">مهام إدارية للمنصة فقط؛ لا تتضمن تشغيل متجر أو محاسبة أو مخزون مؤسسة.</p>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {ownerLinks.map(link => (
              <Link
                key={link.to}
                to={link.to}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-blue-300 hover:shadow-md"
              >
                <div className="flex items-start gap-3">
                  <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-slate-950 text-white">
                    <FileText className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="font-black text-slate-950">{link.label}</p>
                    <p className="mt-2 text-xs leading-5 text-slate-600"><span className="font-bold text-slate-800">طريقة التنفيذ: </span>{link.method}</p>
                    <p className="mt-1 text-xs leading-5 text-blue-700"><span className="font-bold">النتيجة: </span>{link.result}</p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
