import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  Building2,
  CheckCircle2,
  FileText,
  Layers,
  RefreshCw,
  Shield,
} from "lucide-react";
import { trpc } from "@/lib/trpc";

const ownerDestinations = [
  {
    title: "مركز التنفيذ الذكي",
    method: "اختيار المسار المتخصص وربطه بنفس طلب المالك، ثم تحويل الطلب إلى قناة التنفيذ الموثقة مع بقاء التنفيذ الحساس خلف الموافقة.",
    result: "مسار واحد من اختيار التخصص إلى الإيصال والتنفيذ، دون فقد سياق التوجيه أو إنشاء مسار موازٍ.",
    path: "/admin/agent-console",
    icon: Activity,
  },
  {
    title: "إدارة المؤسسات",
    method: "عرض المؤسسات المسجلة واختيار المؤسسة المقصودة صراحةً قبل أي تعديل.",
    result: "لا تختلط جلسة مالك المنصة بمساحة عمل أي مؤسسة.",
    path: "/admin/platform",
    icon: Building2,
  },
  {
    title: "القطاعات والحزم",
    method: "تحديد القطاعات والخدمات للمؤسسة المختارة فقط مع تسجيل التغيير.",
    result: "كل مؤسسة تحصل على نطاقها المصرح دون تفعيل ضمني أو انتقال بين العملاء.",
    path: "/admin/modules",
    icon: Layers,
  },
  {
    title: "الاشتراكات",
    method: "مراجعة حالة الاشتراك والخدمات المرتبطة قبل اعتماد أي تغيير.",
    result: "حالة اشتراك واضحة وقابلة للمراجعة دون التأثير في مؤسسة أخرى.",
    path: "/admin/subscription-control",
    icon: CheckCircle2,
  },
  {
    title: "مراقبة المنصة",
    method: "قراءة حالة التشغيل والعوائق والأدلة من المصدر الرسمي.",
    result: "معرفة ما يعمل وما تعطل وما يحتاج إصلاحاً دون افتراضات.",
    path: "/admin/platform-monitor",
    icon: Activity,
  },
  {
    title: "جاهزية المنصة",
    method: "مراجعة بوابات الجاهزية قبل اعتماد النشر أو التغيير الحساس.",
    result: "قرار مبني على فحص مثبت مع رجوع آمن عند الفشل.",
    path: "/admin/readiness-overview",
    icon: Shield,
  },
  {
    title: "المصادر",
    method: "مراجعة المصدر والإصدار والدليل المرتبط بكل تغيير من مكان واحد.",
    result: "منع تعدد مصادر الحقيقة ومنع بناء مسار موازٍ.",
    path: "/admin/source-manager",
    icon: FileText,
  },
  {
    title: "سجل نشاط المنصة",
    method: "تتبع القرارات والتغييرات التشغيلية حسب وقتها وصاحبها ونطاقها.",
    result: "سلسلة مراجعة واضحة لأي تغيير مهم داخل المنصة.",
    path: "/admin/activity-log",
    icon: FileText,
  },
] as const;

function Metric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
      <p className="text-xs text-slate-400">{label}</p>
      <p className="mt-1 text-2xl font-black text-white">{value}</p>
      <p className="mt-1 text-xs leading-5 text-slate-400">{detail}</p>
    </div>
  );
}

export default function CommandCenter() {
  const navigate = useNavigate();
  const tenantsQuery = trpc.modules.listTenants.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });
  const monitorQuery = trpc.platformMonitor.status.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });

  const totals = useMemo(() => {
    const tenants = tenantsQuery.data ?? [];
    const active = tenants.filter(tenant => tenant.status === "active").length;
    const modules = tenants.reduce((sum, tenant) => sum + tenant.enabledModules.length, 0);
    return { tenants: tenants.length, active, modules };
  }, [tenantsQuery.data]);

  const refresh = () => {
    void tenantsQuery.refetch();
    void monitorQuery.refetch();
  };

  return (
    <div className="min-h-screen bg-slate-950 text-white" dir="rtl">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-slate-950/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-4 md:px-6">
          <div>
            <p className="text-xs font-bold text-emerald-300">نطاق مالك المنصة فقط</p>
            <h1 className="mt-1 text-xl font-black">مركز القيادة السيادي</h1>
            <p className="mt-1 text-xs text-slate-400">إدارة المنصة والمؤسسات والجاهزية والتنفيذ الذكي من مصدر واحد، دون الدخول في تشغيل مؤسسة عميل.</p>
          </div>
          <button
            type="button"
            onClick={refresh}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 text-sm font-bold hover:bg-white/10"
          >
            <RefreshCw className={`h-4 w-4 ${tenantsQuery.isFetching || monitorQuery.isFetching ? "animate-spin" : ""}`} />
            تحديث
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 md:px-6">
        <section className="rounded-3xl border border-emerald-400/20 bg-emerald-400/5 p-5">
          <div className="flex items-start gap-3">
            <Shield className="mt-1 h-6 w-6 shrink-0 text-emerald-300" />
            <div>
              <h2 className="font-black text-emerald-100">فصل المالك عن المستأجر</h2>
              <p className="mt-2 text-sm leading-7 text-slate-300">
                هذه الشاشة لا تعرض نقطة بيع أو مخزون أو محاسبة أو تشغيل يومي لمؤسسة. اختيار مؤسسة هنا يعني إدارتها من مستوى المنصة فقط، ولا يحوّل جلسة المالك إلى جلسة مستأجر.
              </p>
            </div>
          </div>
        </section>

        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Metric
            label="المؤسسات المسجلة"
            value={tenantsQuery.isLoading ? "…" : new Intl.NumberFormat("ar-SA").format(totals.tenants)}
            detail="تظهر من السجل الرسمي للمنصة"
          />
          <Metric
            label="المؤسسات النشطة"
            value={tenantsQuery.isLoading ? "…" : new Intl.NumberFormat("ar-SA").format(totals.active)}
            detail="لا يتم احتساب المؤسسة الموقوفة كنشطة"
          />
          <Metric
            label="الخدمات المفعلة"
            value={tenantsQuery.isLoading ? "…" : new Intl.NumberFormat("ar-SA").format(totals.modules)}
            detail="إجمالي الخدمات المفعلة عبر المؤسسات"
          />
          <Metric
            label="تقدم الجاهزية"
            value={monitorQuery.isLoading || monitorQuery.isError ? "—" : `${new Intl.NumberFormat("ar-SA").format(monitorQuery.data?.overall_progress_percent ?? 0)}٪`}
            detail="لا تعرض النسبة عند تعذر القياس"
          />
        </section>

        {(tenantsQuery.isError || monitorQuery.isError) && (
          <section className="rounded-2xl border border-amber-400/20 bg-amber-400/10 p-4 text-sm leading-6 text-amber-100">
            تعذر قياس جزء من حالة المنصة. لم تُستبدل البيانات بقيم تقديرية؛ أعد التحديث أو افتح مراقبة المنصة لمعرفة العائق.
          </section>
        )}

        <section>
          <div className="mb-3">
            <h2 className="text-base font-black">أعمال مالك المنصة</h2>
            <p className="mt-1 text-xs text-slate-400">كل بطاقة تذكر المهمة وطريقة تنفيذها والنتيجة دون عرض أسماء الأدوات الداخلية.</p>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {ownerDestinations.map(item => (
              <button
                type="button"
                key={item.path}
                onClick={() => navigate(item.path)}
                className="rounded-2xl border border-white/10 bg-white/5 p-4 text-right transition hover:border-emerald-400/30 hover:bg-white/10"
              >
                <div className="flex items-start gap-3">
                  <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-400/10">
                    <item.icon className="h-5 w-5 text-emerald-300" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-black">{item.title}</p>
                    <p className="mt-2 text-xs leading-6 text-slate-300"><span className="font-bold text-white">طريقة التنفيذ: </span>{item.method}</p>
                    <p className="mt-1 text-xs leading-6 text-emerald-200"><span className="font-bold">النتيجة: </span>{item.result}</p>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}