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
import { ENTERPRISE_MODULE_CATALOG } from "@shared/enterprise-modules";

function formatNumber(value: number): string {
  return new Intl.NumberFormat("ar-SA").format(value);
}

function planLabel(value: string): string {
  const labels: Record<string, string> = {
    free: "مجانية",
    trial: "تجريبية",
    basic: "أساسية",
    standard: "قياسية",
    professional: "احترافية",
    pro: "احترافية",
    business: "أعمال",
    enterprise: "مؤسسية",
    founder: "تأسيسية",
    platform: "مالك المنصة",
  };
  return labels[value.trim().toLowerCase()] ?? "مخصصة";
}

function moduleLabel(code: string): string {
  return ENTERPRISE_MODULE_CATALOG.find(item => item.id === code)?.labelAr ?? "خدمة مفعلة";
}

function ErrorCard({ title, message }: { title: string; message: string }) {
  return (
    <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4" dir="rtl">
      <div className="flex items-start gap-3">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
        <div>
          <p className="font-bold text-amber-950">{title}</p>
          <p className="mt-1 text-sm leading-6 text-amber-900">{message}</p>
        </div>
      </div>
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  detail,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm text-slate-500">{label}</p>
          <p className="mt-2 text-3xl font-black text-slate-950">{value}</p>
          <p className="mt-1 text-xs leading-5 text-slate-500">{detail}</p>
        </div>
        <div className="grid size-11 place-items-center rounded-xl bg-blue-50 text-blue-700">
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
}

const ownerSections = [
  { to: "/command", title: "مركز القيادة", description: "حالة المنصة والقرارات العليا من نطاق المالك فقط." },
  { to: "/admin/modules", title: "الخدمات والحزم", description: "تحديد خدمات المؤسسة المختارة صراحةً دون الانتقال إلى تشغيلها اليومي." },
  { to: "/admin/subscription-control", title: "الاشتراكات", description: "مراجعة الاشتراك والخدمات المرتبطة قبل اعتماد التغيير." },
  { to: "/admin/platform-monitor", title: "حالة المنصة", description: "العوائق والحالة الفعلية والأدلة التشغيلية." },
  { to: "/admin/readiness-overview", title: "جاهزية المنصة", description: "بوابات الجاهزية قبل النشر أو التغيير الحساس." },
  { to: "/admin/source-manager", title: "مصادر النظام", description: "المصدر والإصدار والدليل مع بقاء مصدر حقيقة واحد." },
  { to: "/admin/activity-log", title: "سجل نشاط المنصة", description: "تتبع القرارات والتغييرات المهمة على مستوى المنصة." },
] as const;

export default function PlatformOwner() {
  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(null);

  // إثبات هوية مالك المنصة يسبق أي طلب متعدد المؤسسات.
  const sessionQuery = trpc.modules.current.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });
  const ownerScope = sessionQuery.data?.access.isPlatformOwner === true
    && sessionQuery.data?.access.shell === "PLATFORM_OWNER";

  const tenantsQuery = trpc.modules.listTenants.useQuery(undefined, {
    enabled: ownerScope,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const monitorQuery = trpc.platformMonitor.status.useQuery(undefined, {
    enabled: ownerScope,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const configQuery = trpc.modules.tenantConfig.useQuery(
    { tenantId: selectedTenantId ?? "" },
    { enabled: ownerScope && Boolean(selectedTenantId), retry: false },
  );

  const tenants = ownerScope ? (tenantsQuery.data ?? []) : [];
  const totals = useMemo(() => {
    const active = tenants.filter(tenant => tenant.status === "active").length;
    const services = tenants.reduce((sum, tenant) => sum + tenant.enabledModules.length, 0);
    return { active, suspended: tenants.length - active, services };
  }, [tenants]);

  if (sessionQuery.isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 p-8 text-center text-sm text-slate-500" dir="rtl">
        جارٍ التحقق من نطاق المالك…
      </div>
    );
  }

  if (sessionQuery.isError || !ownerScope) {
    return (
      <div className="min-h-screen bg-slate-50 p-6" dir="rtl">
        <div className="mx-auto max-w-xl">
          <ErrorCard
            title="هذه منطقة مالك المنصة فقط"
            message="إدارة المؤسسة أو التطبيق لا تمنح صلاحية إدارة المنصة أو الاطلاع على مؤسسات أخرى. لم يتم طلب أو عرض بيانات المالك."
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50" dir="rtl">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 md:px-6">
          <div className="flex items-center gap-3">
            <div className="grid size-11 place-items-center rounded-xl bg-slate-950 text-white">
              <Shield className="h-6 w-6" />
            </div>
            <div>
              <p className="text-xs font-bold text-blue-700">خاص بمالك المنصة</p>
              <h1 className="text-xl font-black text-slate-950">إدارة المنصة</h1>
              <p className="mt-1 text-sm text-slate-500">المؤسسات والحزم والاشتراكات والجاهزية والمصادر فقط.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link to="/command" className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50">
              مركز القيادة
            </Link>
            <button
              type="button"
              onClick={() => {
                void sessionQuery.refetch();
                void tenantsQuery.refetch();
                void monitorQuery.refetch();
              }}
              className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-slate-950 px-4 text-sm font-bold text-white"
            >
              <RefreshCw className={`h-4 w-4 ${sessionQuery.isFetching || tenantsQuery.isFetching || monitorQuery.isFetching ? "animate-spin" : ""}`} />
              تحديث
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 md:px-6">
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
            <div>
              <p className="font-black text-emerald-950">جلسة مالك المنصة مثبتة</p>
              <p className="mt-1 text-sm leading-6 text-emerald-800">
                لا توجد مؤسسة عميل محددة في هذه الجلسة. اختيار مؤسسة أدناه لإدارة حزمها لا يحوّل جلسة المالك إلى جلسة مستأجر ولا يفتح مبيعاتها أو مخزونها أو محاسبتها.
              </p>
            </div>
          </div>
        </section>

        {tenantsQuery.isError ? <ErrorCard title="تعذر قراءة المؤسسات" message={tenantsQuery.error.message} /> : null}
        {monitorQuery.isError ? <ErrorCard title="تعذر قياس حالة المنصة" message={monitorQuery.error.message} /> : null}

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard icon={Building2} label="المؤسسات المسجلة" value={tenantsQuery.isLoading ? "…" : formatNumber(tenants.length)} detail={tenantsQuery.isError ? "تعذر القياس" : `${formatNumber(totals.active)} نشطة · ${formatNumber(totals.suspended)} موقوفة`} />
          <StatCard icon={Layers} label="الخدمات المفعلة" value={tenantsQuery.isLoading ? "…" : formatNumber(totals.services)} detail="الإجمالي عبر المؤسسات" />
          <StatCard icon={Activity} label="تقدم الجاهزية" value={monitorQuery.isLoading || monitorQuery.isError ? "—" : `${formatNumber(monitorQuery.data?.overall_progress_percent ?? 0)}٪`} detail="لا تظهر نسبة عند تعذر القياس" />
          <StatCard icon={FileText} label="المهام المسجلة" value={monitorQuery.isLoading || monitorQuery.isError ? "—" : formatNumber(monitorQuery.data?.tasks?.length ?? 0)} detail="مهام حالة المنصة المسجلة" />
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="font-black text-slate-950">المؤسسات</h2>
              <p className="mt-1 text-xs text-slate-500">الاختيار هنا لإدارة مستوى المنصة فقط.</p>
            </div>
            <span className="text-sm font-bold text-slate-500">{tenantsQuery.isError ? "—" : formatNumber(tenants.length)}</span>
          </div>

          {tenantsQuery.isLoading ? (
            <div className="p-8 text-center text-sm text-slate-500">جارٍ التحميل…</div>
          ) : tenants.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">لا توجد مؤسسات مسجلة.</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {tenants.map(tenant => (
                <div key={tenant.id} className="p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-bold text-slate-950">{tenant.name}</p>
                      <p className="mt-1 text-xs text-slate-500">الحزمة: {planLabel(tenant.plan)} · الخدمات: {formatNumber(tenant.enabledModules.length)}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${tenant.status === "active" ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`}>
                        {tenant.status === "active" ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
                        {tenant.status === "active" ? "نشطة" : "موقوفة"}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedTenantId(current => current === tenant.id ? null : tenant.id)}
                        className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700"
                      >
                        {selectedTenantId === tenant.id ? "إغلاق" : "إدارة الحزمة"}
                      </button>
                    </div>
                  </div>

                  {selectedTenantId === tenant.id ? (
                    <div className="mt-4 rounded-xl bg-slate-50 p-4">
                      {configQuery.isLoading ? (
                        <p className="text-sm text-slate-500">جارٍ قراءة الحزمة…</p>
                      ) : configQuery.isError ? (
                        <p className="text-sm text-red-700">تعذر قراءة الحزمة.</p>
                      ) : configQuery.data ? (
                        <div>
                          <p className="text-xs font-bold text-slate-600">الخدمات الحالية</p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            {configQuery.data.enabledModules.map(code => (
                              <span key={code} className="rounded-full bg-white px-3 py-1 text-xs font-medium text-slate-700 shadow-sm">{moduleLabel(code)}</span>
                            ))}
                          </div>
                          <Link to="/admin/modules" className="mt-4 inline-flex rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white">
                            تعديل الخدمات والحزم
                          </Link>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <h2 className="mb-3 font-black text-slate-950">إدارة مستوى المنصة</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {ownerSections.map(section => (
              <Link key={section.to} to={section.to} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-blue-300 hover:shadow-md">
                <p className="font-bold text-slate-950">{section.title}</p>
                <p className="mt-1 text-xs leading-5 text-slate-500">{section.description}</p>
              </Link>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
