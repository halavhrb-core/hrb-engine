import {
  ArrowLeft,
  Calculator,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Factory,
  Gauge,
  LockKeyhole,
  Package,
  Settings2,
  ShieldCheck,
  Sparkles,
  Sprout,
  TriangleAlert,
} from "lucide-react";
import { useNavigate } from "react-router-dom";

import { buildEnterpriseNavigation } from "@/navigation/enterpriseNavigation";
import { trpc } from "@/lib/trpc";

import { InstitutionOperations } from "@/components/InstitutionOperations";
import InstallAppButton from "@/components/InstallAppButton";

export default function SubscriberDashboard() {
  const navigate = useNavigate();
  const modules = trpc.modules.current.useQuery(undefined, { retry: 1 });
  const advisor = trpc.tenantAdvisor.status.useQuery(undefined, {
    retry: 1,
    refetchInterval: 20_000,
    refetchOnWindowFocus: true,
  });

  const tenantName =
    modules.data?.tenant.name ?? advisor.data?.tenant.name ?? "مؤسستك";
  const isFactory = advisor.data?.template.id === "FACTORY";
  const capture = advisor.data?.capture.latest;
  const primaryGuidance = advisor.data?.guidance?.[0] ?? null;

  const config = modules.data;
  const allowedPaths = new Set(config && !config.access.isPlatformOwner ? buildEnterpriseNavigation({
    enabledModules: config.enabledModules,
    permissions: config.access.permissions,
    role: config.access.role,
    isPlatformOwner: config.access.isPlatformOwner,
    activityTemplate: config.activityTemplate,
  }).flatMap(group => group.items.map(item => item.path)) : []);
  if (config && !config.access.isPlatformOwner) {
    allowedPaths.add("/privacy");
    if (config.access.role === "admin" && config.enabledModules.includes("settings")) {
      for (const path of ["/activation", "/onboarding", "/setup/template"]) allowedPaths.add(path);
    }
  }

  const advisorAction = { path: "/advisor", title: "افتح مستشار المؤسسة" } as const;
  const actions = [
    {title:"مواقع المؤسسة",description:"إضافة الموقع ثم المسح والأجهزة والمخزون.",path:"/locations/branches",icon:Factory,className:"bg-blue-700"},
    {
      title: "المنشآت والكاميرات التجارية",
      description: "أجهزة كل موقع وحالة اتصال الكاميرات.",
      path: "/monitoring/cameras",
      icon: Camera,
      className: "bg-indigo-700",
    },
    {
      title: "المزارع",
      description: "متابعة الحقول والمحاصيل ودورات الإنتاج.",
      path: "/sectors/agriculture",
      icon: Sprout,
      className: "bg-emerald-700",
    },
    {
      title: "مركز القيادة المالي",
      description: "مراجعة الحسابات والفواتير والتقارير المالية.",
      path: "/accounting",
      icon: Calculator,
      className: "bg-sky-700",
    },
    {
      title: "تصوير الموقع الذكي",
      description: capture
        ? `استكمال جولة الموقع من ${Math.round(capture.completionPercent)}% حتى التغطية المطلوبة.`
        : "جولة تصوير موجهة للموقع والمخزون والمعدات والكاميرات.",
      path: "/smart-capture",
      icon: Camera,
      className: "bg-blue-600",
    },
    {
      title: "تجهيز النشاط",
      description: isFactory
        ? "إعداد المصنع والإنتاج والمواد الخام والمخزون والمشتريات."
        : "اختر نوع النشاط ليضبط HRB الوحدات المناسبة تلقائياً.",
      path: isFactory ? "/tasks" : "/setup/template",
      icon: isFactory ? Factory : Settings2,
      className: "bg-slate-700",
    },
    {
      title: "رحلة التفعيل",
      description: advisor.data?.admission.allowed
        ? "بوابة البيانات مفتوحة؛ راجع تقدم الإعداد والمصادر."
        : "أكمل التحقق والخصوصية والعزل قبل إدخال البيانات الحقيقية.",
      path: "/activation",
      icon: ClipboardCheck,
      className: advisor.data?.admission.allowed
        ? "bg-blue-600"
        : "bg-amber-600",
    },
    {
      title: isFactory ? "الإنتاج والتصنيع" : "المخزون والتشغيل",
      description: isFactory
        ? "دفعات الإنتاج والمواد والمخزون المرتبط بالمصنع."
        : "الأصناف والمستودعات والحركات التشغيلية.",
      path: isFactory ? "/sectors/manufacturing" : "/inventory",
      icon: isFactory ? Factory : Package,
      className: "bg-violet-600",
    },
    {
      title: "الخصوصية والموافقات",
      description: advisor.data?.consent.aiExternalProcessing
        ? "موافقة المستشار الذكي فعالة ويمكن سحبها في أي وقت."
        : "فعّل فقط الموافقات التي تحتاجها المؤسسة.",
      path: "/privacy",
      icon: ShieldCheck,
      className: "bg-blue-700",
    },
  ] as const;
  const suggestedPath = primaryGuidance?.actionPath;
  const showSuggestion = Boolean(suggestedPath && primaryGuidance?.actionLabel && allowedPaths.has(suggestedPath));
  const visibleActions = actions.filter(action =>
    allowedPaths.has(action.path) && !(showSuggestion && action.path === suggestedPath),
  );

  return (
    <main className="min-h-screen bg-slate-50 p-4 md:p-8" dir="rtl">
      <div className="mx-auto max-w-7xl space-y-6">
        <header className="rounded-3xl bg-slate-950 p-6 text-white shadow-sm md:p-8">
          <div className="flex flex-wrap items-start justify-between gap-5">
            <div className="max-w-3xl">
              <p className="flex items-center gap-2 text-sm font-bold text-blue-300">
                <Sparkles className="h-4 w-4" />
                مساحة المؤسسة في HRB
              </p>
              <h1 className="mt-2 text-2xl font-black md:text-3xl">
                {tenantName}
              </h1>
              <p className="mt-3 text-sm leading-7 text-slate-200">
                لا توجد لوحة عامة ثابتة لكل الأنشطة. HRB يقرأ حالة مؤسستك ويظهر
                الخطوات والخدمات المناسبة لها فقط، مع فصل بيانات كل مؤسسة عن
                غيرها.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <InstallAppButton />
              <button
                type="button"
                disabled={!allowedPaths.has(advisorAction.path)}
                onClick={() => navigate(advisorAction.path)}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-500 px-4 py-2 text-sm font-black text-slate-950"
              >
                {advisorAction.title}
                <ArrowLeft className="h-4 w-4" />
              </button>
            </div>
          </div>
        </header>

        {advisor.isError ? (
          <section className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <div className="flex items-start gap-3">
              <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" />
              <p>
                تعذر تحديث التوجيه التلقائي الآن؛ بقية شاشات المؤسسة ما زالت
                متاحة.
              </p>
            </div>
          </section>
        ) : null}

        {primaryGuidance ? (
          <section className="rounded-2xl border border-blue-200 bg-blue-50 p-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-4xl">
                <p className="text-xs font-black text-blue-700">
                  الخطوة المقترحة الآن
                </p>
                <h2 className="mt-1 text-lg font-black text-blue-950">
                  {primaryGuidance.title}
                </h2>
                <p className="mt-2 text-sm leading-6 text-blue-900">
                  {primaryGuidance.detail}
                </p>
              </div>
              {showSuggestion && suggestedPath && suggestedPath !== advisorAction.path ? (
                <button
                  type="button"
                  onClick={() => navigate(suggestedPath)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white"
                >
                  {primaryGuidance.actionLabel}
                  <ArrowLeft className="h-4 w-4" />
                </button>
              ) : null}
            </div>
          </section>
        ) : null}

        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start gap-3">
              {advisor.data?.tenant.active ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 text-blue-600" />
              ) : (
                <LockKeyhole className="mt-0.5 h-5 w-5 text-amber-600" />
              )}
              <div>
                <p className="font-black text-slate-950">حساب المؤسسة</p>
                <p className="mt-1 text-xs text-slate-600">
                  {advisor.data?.tenant.active ? "نشط" : "ينتظر التفعيل"}
                </p>
              </div>
            </div>
          </article>

          <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start gap-3">
              {advisor.data?.admission.allowed ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 text-blue-600" />
              ) : (
                <LockKeyhole className="mt-0.5 h-5 w-5 text-amber-600" />
              )}
              <div>
                <p className="font-black text-slate-950">البيانات الحقيقية</p>
                <p className="mt-1 text-xs text-slate-600">
                  {advisor.data?.admission.allowed
                    ? "مسموحة ضمن الصلاحيات"
                    : "مقفلة حتى اكتمال المتطلبات"}
                </p>
              </div>
            </div>
          </article>

          <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start gap-3">
              <Camera className="mt-0.5 h-5 w-5 text-blue-600" />
              <div>
                <p className="font-black text-slate-950">التصوير الذكي</p>
                <p className="mt-1 text-xs text-slate-600">
                  {capture
                    ? `${Math.round(capture.completionPercent)}% من الجولة مكتمل`
                    : advisor.data?.capture.startAllowed
                      ? "جاهز للبدء"
                      : "ظاهر ويعرض المتطلبات قبل التفعيل"}
                </p>
              </div>
            </div>
          </article>

          <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start gap-3">
              <Gauge className="mt-0.5 h-5 w-5 text-indigo-600" />
              <div>
                <p className="font-black text-slate-950">المستشار التشغيلي</p>
                <p className="mt-1 text-xs text-slate-600">
                  {advisor.data?.ai.canUseAdvisor
                    ? "جاهز للعمل داخل نطاق المؤسسة"
                    : "ينتظر المتطلبات أو الموافقة"}
                </p>
              </div>
            </div>
          </article>
        </section>

        <InstitutionOperations enabled={advisor.data?.admission.allowed === true} />
        <section>
          <div className="mb-3">
            <h2 className="text-xl font-black text-slate-950">ابدأ من هنا</h2>
            <p className="mt-1 text-sm text-slate-600">
              كل بطاقة تدخل إلى الوظيفة نفسها؛ لا توجد تطبيقات منفصلة أو بيانات
              تجريبية مخفية.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {visibleActions.map(action => {
              const Icon = action.icon;
              return (
                <button
                  key={action.title}
                  type="button"
                  onClick={() => navigate(action.path)}
                  className="group rounded-2xl border border-slate-200 bg-white p-5 text-right shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                >
                  <span
                    className={`flex h-11 w-11 items-center justify-center rounded-xl ${action.className}`}
                  >
                    <Icon className="h-5 w-5 text-white" />
                  </span>
                  <h3 className="mt-4 font-black text-slate-950">
                    {action.title}
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    {action.description}
                  </p>
                  <span className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-slate-500">
                    فتح
                    <ArrowLeft className="h-3.5 w-3.5" />
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}
