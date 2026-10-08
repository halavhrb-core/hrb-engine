import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  CircleDashed,
  KeyRound,
  Link2,
  Loader2,
  LogIn,
  PlugZap,
  ShieldCheck,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import { marketingServiceTarget } from "@shared/marketingReturn";

const labels: Record<string, string> = {
  BUSINESS_IDENTITY: "هوية المنشأة",
  ACCOUNTING: "المحاسبة",
  INVENTORY: "المخزون",
  CUSTOMERS_SUPPLIERS: "العملاء والموردون",
  USERS_EMPLOYEES: "المستخدمون والموظفون",
  POS_CASHIERS: "نقاط البيع والصناديق",
  LICENSES_COMPLIANCE: "التراخيص والامتثال",
  VEHICLES_GPS: "المركبات والتتبع",
  CAMERAS: "الكاميرات والأدلة",
  EXTERNAL_INTEGRATIONS: "التكاملات الخارجية",
};

function errorText(error: unknown) {
  return error && typeof error === "object" && "message" in error
    ? String((error as { message?: unknown }).message ?? "تعذر إكمال العملية")
    : "تعذر إكمال العملية";
}

export default function ActivationJourneyPage() {
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const bootstrapToken = new URLSearchParams(window.location.search).get("retailClosure")?.trim() ?? "";
  const requestedNext = marketingServiceTarget(new URLSearchParams(window.location.search).get("next"));
  const returnPath = `${window.location.pathname}${window.location.search}`;
  const session = trpc.auth.me.useQuery(undefined, { retry: false, refetchOnWindowFocus: false });
  const signedIn = Boolean(session.data);
  const bootstrap = trpc.retailOperationalControls.closure.resolveBootstrap.useQuery(
    { token: bootstrapToken },
    { enabled: bootstrapToken.length >= 32, retry: false, refetchOnWindowFocus: false },
  );
  const policy = trpc.businessOnboarding.entryPolicy.useQuery(undefined, { enabled: signedIn, retry: 1 });
  const journey = trpc.businessOnboarding.journey.useQuery(undefined, { enabled: signedIn, retry: 1 });
  const startTrial = trpc.businessOnboarding.startTrialActivation.useMutation();
  const submitIdentity = trpc.businessOnboarding.submitBusinessIdentity.useMutation();
  const seedRoles = trpc.businessOnboarding.seedRoleTemplates.useMutation();
  const mirrorsQuery = trpc.businessOnboarding.listSourceMirrors.useQuery(undefined, { enabled: signedIn, retry: 1 });
  const registerMirror = trpc.businessOnboarding.registerSourceMirror.useMutation();
  const claimClosure = trpc.retailOperationalControls.closure.claimBootstrap.useMutation();
  const [businessLegalName, setBusinessLegalName] = useState("");
  const [commercialRegistration, setCommercialRegistration] = useState("");
  const [sourceLabel, setSourceLabel] = useState("");
  const [sourceMethod, setSourceMethod] = useState<"API" | "READ_ONLY_DB" | "CSV" | "EXCEL" | "SFTP" | "WEBHOOK" | "LOCAL_AGENT" | "POS" | "ACCOUNTING" | "BACKUP" | "PASSPORT" | "MANUAL" | "DOCUMENT" | "GPS_IOT" | "CAMERA_NVR">("CSV");
  const [notice, setNotice] = useState<string | null>(null);

  // A verified tenant resumes its selected service via the guarded subscriber gate.
  // No automatic navigation is allowed while legal data admission is locked.
  useEffect(() => {
    if (!requestedNext || !journey.data?.realDataAllowed || journey.data.identity?.verification_status !== "VERIFIED") return;
    navigate("/subscriber?next=" + encodeURIComponent(requestedNext), { replace: true });
  }, [requestedNext, journey.data, navigate]);

  useEffect(() => {
    if (businessLegalName.trim()) return;
    const identity = journey.data?.identity as { legal_name?: unknown; tenant_name?: unknown } | null | undefined;
    const suggestedName = String(identity?.legal_name ?? identity?.tenant_name ?? "").trim();
    if (suggestedName) setBusinessLegalName(suggestedName);
  }, [businessLegalName, journey.data?.identity]);

  const refresh = async () => {
    await Promise.all([
      utils.businessOnboarding.entryPolicy.invalidate(),
      utils.businessOnboarding.journey.invalidate(),
      utils.businessOnboarding.listSourceMirrors.invalidate(),
    ]);
  };

  const claimRetailClosure = async () => {
    if (bootstrapToken.length < 32) return;
    setNotice(null);
    try {
      const result = await claimClosure.mutateAsync({ token: bootstrapToken });
      navigate(`/retail/operations?closure=${encodeURIComponent(result.closureId)}`, { replace: true });
    } catch (error) {
      setNotice(errorText(error));
    }
  };

  const runTrial = async () => {
    setNotice(null);
    try {
      await startTrial.mutateAsync();
      setNotice("بدأت تجربة المنشأة لمدة 30 يوماً على المستأجر الحالي. لا تزال البيانات الحقيقية مقفلة حتى اعتماد بوابة القبول النظامي.");
      await refresh();
    } catch (error) {
      setNotice(errorText(error));
    }
  };

  const submitBusinessIdentity = async () => {
    setNotice(null);
    const legalName = businessLegalName.trim();
    if (legalName.length < 2) {
      setNotice("أدخل الاسم النظامي للمنشأة.");
      return;
    }
    try {
      const result = await submitIdentity.mutateAsync({
        legalName,
        commercialRegistration: commercialRegistration.trim() || undefined,
      });
      setCommercialRegistration("");
      setNotice(
        result.verificationStatus === "PENDING"
          ? "تم إيداع هوية المنشأة للمراجعة بحالة PENDING. تبقى بيانات التشغيل الحقيقية مقفلة حتى اعتماد التحقق والسياسات النظامية."
          : `حالة الهوية: ${result.verificationStatus}`,
      );
      await refresh();
    } catch (error) {
      setNotice(errorText(error));
    }
  };

  const prepareRoles = async () => {
    setNotice(null);
    try {
      await seedRoles.mutateAsync();
      setNotice("تم تجهيز قوالب الأدوار داخل مؤسستك. لا يمنح أي قالب صلاحيات مالك منصة HRB.");
    } catch (error) {
      setNotice(errorText(error));
    }
  };

  const addReadOnlyMirror = async () => {
    setNotice(null);
    if (sourceLabel.trim().length < 2) {
      setNotice("أدخل اسماً وصفياً للمصدر من دون عنوان اتصال أو اعتماد.");
      return;
    }
    try {
      await registerMirror.mutateAsync({ sourceLabel: sourceLabel.trim(), sourceMethod });
      setSourceLabel("");
      setNotice("تم تسجيل مرآة المصدر كمسودة قراءة فقط. لا يوجد اتصال خارجي أو لقطة أو كتابة عكسية حتى تتم الخطوات الخادمية المعتمدة.");
      await refresh();
    } catch (error) {
      setNotice(errorText(error));
    }
  };

  if (bootstrapToken && (session.isLoading || bootstrap.isLoading)) {
    return <div className="flex min-h-[420px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>;
  }

  if (bootstrapToken && bootstrap.isError) {
    return (
      <main className="min-h-screen bg-slate-50 p-4 md:p-8" dir="rtl">
        <section className="mx-auto max-w-2xl rounded-2xl border border-red-200 bg-red-50 p-6 text-center shadow-sm">
          <AlertTriangle className="mx-auto h-8 w-8 text-red-600" />
          <h1 className="mt-3 text-lg font-bold text-red-900">رابط التفعيل غير صالح أو منتهي</h1>
          <p className="mt-2 text-sm leading-6 text-red-700">لم تُقرأ أي بيانات منشأة، ولم يُنشأ مستأجر أو اتصال. اطلب رابطاً جديداً من مالك النظام.</p>
        </section>
      </main>
    );
  }

  if (bootstrapToken && bootstrap.data && !signedIn) {
    return (
      <main className="min-h-screen bg-slate-50 p-4 md:p-8" dir="rtl">
        <section className="mx-auto max-w-3xl space-y-5">
          <header className="rounded-3xl bg-slate-950 p-7 text-white shadow-sm">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-500/20"><Link2 className="h-6 w-6 text-blue-200" /></div>
              <div>
                <p className="text-xs font-bold text-blue-200">HRB BUSINESS ACTIVATION</p>
                <h1 className="mt-2 text-2xl font-black">تم التعرف على المنشأة</h1>
                <p className="mt-3 text-lg font-bold text-white">{bootstrap.data.businessLabel}</p>
                <p className="mt-2 text-sm leading-6 text-slate-300">يعرض الرابط اسم المنشأة وحالته فقط. لا يعرض رقم المستأجر أو الفروع أو المخزون أو الموصلات أو أي اعتماد.</p>
              </div>
            </div>
          </header>
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><p className="text-sm font-bold text-slate-950">حالة الرابط: {bootstrap.data.state}</p><p className="mt-1 text-sm text-slate-600">سجّل الدخول بحساب مالك المنشأة الصحيح لإكمال الربط على المؤسسة القائمة نفسها.</p></div>
              <button type="button" onClick={() => navigate(`/login?returnTo=${encodeURIComponent(returnPath)}`)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-bold text-white"><LogIn className="h-4 w-4" />تسجيل الدخول والمتابعة</button>
            </div>
          </section>
        </section>
      </main>
    );
  }

  if (!signedIn || policy.isLoading || journey.isLoading) {
    return <div className="flex min-h-[420px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>;
  }

  if (policy.isError || journey.isError) {
    return (
      <main className="p-4 md:p-8" dir="rtl">
        <section className="mx-auto max-w-3xl rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-red-600" />
          <h1 className="mt-3 text-lg font-bold text-red-900">تعذر تحميل رحلة تفعيل المنشأة</h1>
          <p className="mt-2 text-sm text-red-700">لم يتم بدء تجربة أو تسجيل أي بيانات.</p>
          <button type="button" onClick={() => { void policy.refetch(); void journey.refetch(); }} className="mt-4 rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white">إعادة المحاولة</button>
        </section>
      </main>
    );
  }

  const admission = journey.data?.legalAdmission;
  const trial = policy.data?.trial;
  const trialActive = journey.data?.journey?.activation_status === "TRIAL_ACTIVE";
  const identity = journey.data?.identity as {
    tenant_name?: unknown;
    legal_name?: unknown;
    verification_status?: unknown;
    commercial_registration_on_file?: unknown;
  } | null | undefined;
  const identityStatus = String(identity?.verification_status ?? "NOT_SUBMITTED");
  const identityLocked = ["VERIFYING", "VERIFIED", "SUSPENDED"].includes(identityStatus);
  const commercialRegistrationOnFile = identity?.commercial_registration_on_file === true;

  return (
    <main className="min-h-screen bg-slate-50 p-4 md:p-8" dir="rtl">
      <section className="mx-auto max-w-6xl space-y-5">
        {bootstrapToken && bootstrap.data ? (
          <section className="rounded-2xl border border-blue-200 bg-blue-50 p-5 shadow-sm">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div><p className="text-xs font-bold text-blue-700">رابط تشغيل موجه</p><h2 className="mt-1 text-lg font-black text-slate-950">{bootstrap.data.businessLabel}</h2><p className="mt-1 text-sm leading-6 text-slate-700">بعد المطالبة يتحول هذا الرابط إلى جلسة إقفال مرتبطة بمؤسستك الحالية؛ لا ينشئ tenant جديداً ولا يكشف معرفه.</p></div>
              {bootstrap.data.state === "READY" ? <button type="button" onClick={() => void claimRetailClosure()} disabled={claimClosure.isPending} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-700 px-5 text-sm font-bold text-white disabled:opacity-50">{claimClosure.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}ربط الجلسة بهذه المؤسسة</button> : <span className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-slate-700">{bootstrap.data.state}</span>}
            </div>
          </section>
        ) : null}

        <header className="rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-950 to-slate-900 p-6 text-white shadow-sm">
          <div className="flex flex-col gap-4 md:flex-row md:items-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/10"><Building2 className="h-6 w-6" /></div>
            <div className="flex-1">
              <p className="text-xs font-semibold text-blue-200">ZERO-FRICTION ONBOARDING</p>
              <h1 className="mt-1 text-2xl font-bold">ابدأ بمنشأتك خطوة بخطوة</h1>{requestedNext && <p className="mt-2 text-sm text-blue-100">وجهة الخدمة محفوظة حتى اكتمال التحقق من المؤسسة والصلاحيات.</p>}
              <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-200">سجّل الدخول أولاً، استكشف HRB دون طلب بيانات المنشأة، ثم فعّل المستأجر نفسه عند الاستعداد. لا توجد قاعدة تجربة أو بيانات موازية.</p>
            </div>
            <div className="flex flex-wrap gap-2"><button type="button" onClick={() => navigate("/setup/template")} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-bold text-slate-900 hover:bg-slate-100">اختيار قالب تشغيلي <ArrowLeft className="h-4 w-4" /></button><button type="button" onClick={() => navigate("/settings")} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/20 px-4 py-2 text-sm font-semibold hover:bg-white/10">الإعدادات <ArrowLeft className="h-4 w-4" /></button></div>
          </div>
        </header>

        <section className="rounded-2xl border border-blue-200 bg-blue-50 p-5" aria-label="المسح الذكي للموقع">
          <h2 className="text-lg font-bold text-blue-950">ابدأ بتأسيس موقع مؤسستك بالمسح الذكي</h2>
          <p className="mt-2 text-sm leading-7 text-blue-900">
            بعد اعتماد الهوية والقبول النظامي: عرّف المصنع أو المتجر أو المستودع، صوّر المناطق والمداخل والمخارج،
            أكمل القياسات الموثّقة، ثم استخرج خطة تجهيز كاميرات وحساسات وموازين مقترحة.
            اكتمال صور الموقع منفصل عن اكتمال ربط أجهزته.
          </p>
          <button type="button" onClick={() => navigate("/smart-capture")}
            disabled={journey.data?.identity?.verification_status !== "VERIFIED" || journey.data?.realDataAllowed !== true}
            className="mt-3 min-h-11 rounded-xl bg-blue-900 px-5 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
            تشغيل المسح الذكي للموقع
          </button>
          {(journey.data?.identity?.verification_status !== "VERIFIED" || journey.data?.realDataAllowed !== true) && (
            <p className="mt-2 text-xs text-blue-900">بانتظار تحقق هوية المؤسسة وقبول بياناتها. لا يمكن بدء رفع صور حقيقية قبل إتمام المتطلبات.</p>
          )}
        </section>

        <section className="grid gap-3 md:grid-cols-3">
          {[
            ["QUICK_LOGIN", "دخول سريع", "الهوية أولاً؛ لا تُطلب بيانات المنشأة عند الدخول."],
            ["EXPLORATION", "استكشاف", "راجع الوحدات والقوالب وخطة الربط قبل قبول أي بيانات."],
            ["REAL_BUSINESS_ACTIVATION", "تفعيل المنشأة", "ابدأ تجربة على المستأجر ذاته ثم أكمل بوابة القبول النظامي."],
          ].map(([code, title, description], index) => (
            <article key={code} className={`rounded-2xl border p-4 ${index === 2 ? "border-blue-200 bg-blue-50" : "border-slate-200 bg-white"}`}>
              <p className="font-mono text-xs text-slate-500">{code}</p>
              <h2 className="mt-2 font-bold text-slate-950">{title}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">{description}</p>
            </article>
          ))}
        </section>

        <section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="space-y-5">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-bold text-slate-950">حالة تجربة المنشأة</h2>
                  <p className="mt-1 text-sm text-slate-600">مدة التجربة {trial?.durationDays ?? 30} يوماً. تتحول الاشتراكات المدفوعة على المستأجر والبيانات نفسهما.</p>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-bold ${trialActive ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{trialActive ? "TRIAL_ACTIVE" : "EXPLORATION"}</span>
              </div>
              <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                <button type="button" onClick={() => void runTrial()} disabled={startTrial.isPending || trialActive} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60">
                  {startTrial.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                  {trialActive ? "التجربة مفعلة" : "ابدأ تجربة 30 يوماً"}
                </button>
                <button type="button" onClick={() => void prepareRoles()} disabled={seedRoles.isPending} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 disabled:opacity-60">
                  {seedRoles.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                  جهّز قوالب الأدوار
                </button>
              </div>
              {notice && <p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-700">{notice}</p>}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-bold text-slate-950">هوية المنشأة</h2>
                  <p className="mt-1 text-sm leading-6 text-slate-600">أودع الاسم النظامي، ويمكن إضافة رقم السجل التجاري للمراجعة. لا يتم اعتماد المنشأة تلقائياً، ولا تُفتح البيانات الحقيقية بمجرد الإيداع.</p>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-bold ${identityStatus === "VERIFIED" ? "bg-emerald-100 text-emerald-800" : identityStatus === "REJECTED" ? "bg-red-100 text-red-800" : "bg-amber-100 text-amber-800"}`}>{identityStatus}</span>
              </div>
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                <label className="space-y-1.5 text-sm font-semibold text-slate-700">
                  <span>الاسم النظامي للمنشأة</span>
                  <input
                    value={businessLegalName}
                    onChange={(event) => setBusinessLegalName(event.target.value)}
                    disabled={identityLocked}
                    placeholder="مثال: مؤسسة شموخ الوادي"
                    className="min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm disabled:bg-slate-100"
                  />
                </label>
                <label className="space-y-1.5 text-sm font-semibold text-slate-700">
                  <span>رقم السجل التجاري — اختياري</span>
                  <input
                    value={commercialRegistration}
                    onChange={(event) => setCommercialRegistration(event.target.value)}
                    disabled={identityLocked}
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder={commercialRegistrationOnFile ? "مسجل سابقاً — لا يُعرض" : "أدخل الرقم للمراجعة"}
                    className="min-h-11 w-full rounded-xl border border-slate-200 px-3 text-sm disabled:bg-slate-100"
                  />
                </label>
              </div>
              <p className="mt-3 text-xs leading-5 text-slate-500">يحوّل الخادم رقم السجل إلى SHA-256 قبل التخزين؛ لا يعيد HRB عرض الرقم الخام بعد الإيداع. حالة PENDING تعني «غير متحقق بعد».</p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void submitBusinessIdentity()}
                  disabled={submitIdentity.isPending || identityLocked || businessLegalName.trim().length < 2}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
                >
                  {submitIdentity.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Building2 className="h-4 w-4" />}
                  {identityLocked ? "الهوية مقفلة للمراجعة" : "إيداع الهوية للمراجعة"}
                </button>
                {commercialRegistrationOnFile ? <span className="text-xs font-semibold text-emerald-700">رقم السجل محفوظ بصورة hash فقط</span> : null}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2"><PlugZap className="h-5 w-5 text-blue-600" /><h2 className="font-bold text-slate-950">رحلة الربط التدريجي</h2></div>
              <p className="mt-2 text-sm text-slate-600">كل خطوة تمر بالاكتشاف ثم اللقطة الخام والخريطة والتحقق والتجربة الجافة والمراجعة والاعتماد والقراءة الراجعة والتسوية. لا يُعرض أي مصدر كمتصل قبل دليل خادمي.</p>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                {journey.data?.steps.map((step) => (
                  <div key={step.step} className="flex items-start gap-3 rounded-xl border border-slate-100 p-3">
                    <CircleDashed className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" />
                    <div><p className="font-semibold text-slate-800">{step.order}. {labels[step.step] ?? step.step}</p><p className="mt-1 text-xs text-slate-500">{step.state} · يحتاج نتيجة واضحة قبل الانتقال</p></div>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-start gap-3"><PlugZap className="mt-0.5 h-5 w-5 text-blue-600" /><div><h2 className="font-bold text-slate-950">مرآة المصدر — قراءة فقط</h2><p className="mt-1 text-sm leading-6 text-slate-600">سجّل طريقة المصدر ووصفه فقط. لا تُدخل رابط قاعدة بيانات أو مفتاح API أو كلمة مرور هنا؛ تبقى الاعتمادات في قناة خادمية معتمدة لاحقاً.</p></div></div>
              <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px_auto]"><input value={sourceLabel} onChange={(event) => setSourceLabel(event.target.value)} placeholder="مثال: تصدير المحاسبة الشهري" className="min-h-11 rounded-xl border border-slate-200 px-3 text-sm" /><select value={sourceMethod} onChange={(event) => setSourceMethod(event.target.value as typeof sourceMethod)} className="min-h-11 rounded-xl border border-slate-200 px-3 text-sm"><option value="CSV">CSV</option><option value="EXCEL">Excel</option><option value="ACCOUNTING">Accounting</option><option value="POS">POS</option><option value="READ_ONLY_DB">Read-only DB</option><option value="API">API</option><option value="DOCUMENT">Document</option><option value="GPS_IOT">GPS / IoT</option><option value="CAMERA_NVR">Camera / NVR</option></select><button type="button" onClick={() => void addReadOnlyMirror()} disabled={registerMirror.isPending} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 text-sm font-bold text-white disabled:opacity-60">{registerMirror.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <PlugZap className="h-4 w-4" />}تسجيل قراءة فقط</button></div>
              {mirrorsQuery.isError ? <p className="mt-3 text-sm text-red-700">{mirrorsQuery.error.message}</p> : mirrorsQuery.isLoading ? <p className="mt-3 text-sm text-slate-500">جاري قراءة حالة المصادر…</p> : <div className="mt-4 flex flex-wrap gap-2">{(mirrorsQuery.data ?? []).length === 0 ? <span className="text-sm text-slate-500">لا توجد مصادر مسجلة بعد.</span> : (mirrorsQuery.data ?? []).map((mirror) => <span key={String(mirror.connection_id)} className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700">{String(mirror.source_label)} · {String(mirror.connection_state)} · {String(mirror.access_mode)}</span>)}</div>}
            </section>
          </div>

          <aside className="space-y-4">
            <section id="data-admission" className={`scroll-mt-24 rounded-2xl border p-5 ${admission?.allowed ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"}`}>
              <h2 className="font-bold text-slate-950">بوابة القبول النظامي</h2>
              <p className="mt-2 text-sm font-semibold">{admission?.allowed ? "APPROVED" : "LOCKED"}</p>
              <p className="mt-2 text-sm leading-6 text-slate-700">{admission?.allowed ? "يمكن للواجهات الخاضعة للبوابة قبول بيانات وفق صلاحياتها." : "التجربة لا تعني قبول البيانات. أكمل التسجيل والتحقق والخصوصية والعزل والإقامة قبل أي بيانات حقيقية."}</p>
              {!admission?.allowed && admission?.reasonCodes?.length ? <ul className="mt-3 space-y-1 text-xs text-slate-600">{admission.reasonCodes.map(reason => <li key={reason}>• {reason}</li>)}</ul> : null}
            </section>
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="font-bold text-slate-950">قنوات الدخول</h2>
              <div className="mt-3 space-y-2">{policy.data?.channels.map(channel => <div key={channel.provider} className="flex items-center justify-between gap-2 text-sm"><span>{channel.provider}</span><span className={`rounded-full px-2 py-1 text-xs ${channel.state === "EXTERNAL_GATE" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-600"}`}>{channel.state}</span></div>)}</div>
            </section>
            <section className="rounded-2xl border border-slate-200 bg-white p-5 text-sm leading-6 text-slate-600"><CheckCircle2 className="mb-2 h-5 w-5 text-emerald-600" />Business Owner مسؤول داخل مؤسسته فقط. لا يمنح أي قالب أو خطوة تفعيل صلاحيات Platform Owner.</section>
          </aside>
        </section>
      </section>
    </main>
  );
}
