import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  FileCheck2,
  Landmark,
  Loader2,
  MapPin,
  Save,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { trpc } from "@/lib/trpc";

type SectionKey =
  | "business_profile"
  | "legal_documents"
  | "bank_accounts"
  | "tax_registration"
  | "primary_contacts"
  | "business_addresses";

type FieldDefinition = {
  name: string;
  label: string;
  type?: "text" | "email" | "tel" | "date" | "textarea";
  placeholder?: string;
  dir?: "rtl" | "ltr";
};

type SectionDefinition = {
  key: SectionKey;
  label: string;
  description: string;
  icon: typeof Building2;
  fields: FieldDefinition[];
};

const SECTIONS: SectionDefinition[] = [
  {
    key: "business_profile",
    label: "بيانات المنشأة",
    description: "الاسم والهوية التجارية الأساسية",
    icon: Building2,
    fields: [
      { name: "legalNameAr", label: "الاسم القانوني بالعربية", placeholder: "اسم المنشأة" },
      { name: "legalNameEn", label: "الاسم القانوني بالإنجليزية", dir: "ltr" },
      { name: "businessDescription", label: "صف لنا عمل المؤسسة", type: "textarea", placeholder: "ماذا تبيع أو تنتج أو تقدم؟ وكيف تعمل المؤسسة؟" },
      { name: "productsOrServices", label: "أهم المنتجات أو الخدمات", type: "textarea", placeholder: "اكتب أهم المنتجات أو الخدمات التي تقدمها المؤسسة" },
      { name: "commercialRegistrationNumber", label: "رقم السجل التجاري", dir: "ltr" },
      { name: "nationalUnifiedNumber", label: "الرقم الموحد للمنشأة", dir: "ltr" },
    ],
  },
  {
    key: "legal_documents",
    label: "الوثائق النظامية",
    description: "مراجع الوثائق وتواريخها دون تخزينها في المتصفح",
    icon: FileCheck2,
    fields: [
      { name: "commercialRegistrationNumber", label: "رقم السجل التجاري", dir: "ltr" },
      { name: "commercialRegistrationExpiry", label: "تاريخ انتهاء السجل", type: "date", dir: "ltr" },
      { name: "licenseNumber", label: "رقم الترخيص — إن وجد", dir: "ltr" },
      { name: "licenseExpiry", label: "تاريخ انتهاء الترخيص", type: "date", dir: "ltr" },
    ],
  },
  {
    key: "bank_accounts",
    label: "الحسابات البنكية",
    description: "بيانات الحساب المعتمد للمنشأة",
    icon: Landmark,
    fields: [
      { name: "bankName", label: "اسم البنك" },
      { name: "accountHolder", label: "اسم صاحب الحساب" },
      { name: "iban", label: "IBAN", placeholder: "SA…", dir: "ltr" },
    ],
  },
  {
    key: "tax_registration",
    label: "الزكاة والضريبة",
    description: "معرفات التسجيل الضريبي",
    icon: ShieldCheck,
    fields: [
      { name: "vatNumber", label: "الرقم الضريبي", dir: "ltr" },
      { name: "taxRegistrationNumber", label: "رقم تسجيل الزكاة/الضريبة", dir: "ltr" },
      { name: "taxRegistrationExpiry", label: "تاريخ الانتهاء — إن وجد", type: "date", dir: "ltr" },
    ],
  },
  {
    key: "primary_contacts",
    label: "جهات الاتصال",
    description: "بيانات المسؤول الأساسي",
    icon: UserRound,
    fields: [
      { name: "contactName", label: "اسم المسؤول" },
      { name: "phone", label: "رقم الجوال", type: "tel", dir: "ltr" },
      { name: "email", label: "البريد الإلكتروني", type: "email", dir: "ltr" },
      { name: "jobTitle", label: "المسمى الوظيفي" },
    ],
  },
  {
    key: "business_addresses",
    label: "العنوان الوطني",
    description: "عنوان المنشأة وموقعها البريدي",
    icon: MapPin,
    fields: [
      { name: "nationalAddressShortCode", label: "العنوان المختصر", dir: "ltr" },
      { name: "city", label: "المدينة" },
      { name: "district", label: "الحي" },
      { name: "street", label: "الشارع" },
      { name: "buildingNumber", label: "رقم المبنى", dir: "ltr" },
      { name: "postalCode", label: "الرمز البريدي", dir: "ltr" },
    ],
  },
];

function errorMessage(error: unknown): string {
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message?: unknown }).message ?? "تعذر إكمال العملية");
  }
  return "تعذر إكمال العملية";
}

export default function OnboardingWizardV56() {
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const admissionQuery = trpc.ownerAdmission.status.useQuery(undefined, { retry: 1 });
  const grantMutation = trpc.ownerAdmission.grantSelf.useMutation();
  const [sectionKey, setSectionKey] = useState<SectionKey>("business_profile");
  const [payload, setPayload] = useState<Record<string, unknown>>({});
  const [version, setVersion] = useState<number | undefined>();
  const [submittedAt, setSubmittedAt] = useState<Date | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const payloadRef = useRef(payload);
  const versionRef = useRef(version);

  useEffect(() => {
    payloadRef.current = payload;
  }, [payload]);
  useEffect(() => {
    versionRef.current = version;
  }, [version]);

  const hasAdmission = admissionQuery.data?.active === true;
  const draftQuery = trpc.ownerAdmission.loadDraft.useQuery(
    { sectionKey },
    { enabled: hasAdmission, retry: 1, refetchOnWindowFocus: false },
  );
  const saveMutation = trpc.ownerAdmission.saveDraft.useMutation();
  const submitMutation = trpc.ownerAdmission.submitDraft.useMutation();
  const autoConfigureMutation = trpc.sectorTemplateSetup.autoConfigureFromProfile.useMutation();

  useEffect(() => {
    if (!hasAdmission || !draftQuery.isSuccess) return;
    const draft = draftQuery.data;
    setPayload(draft?.payload ?? {});
    setVersion(draft?.version);
    setSubmittedAt(draft?.submittedAt ?? null);
    setDirty(false);
    setSaveError(null);
  }, [draftQuery.data, draftQuery.isSuccess, hasAdmission, sectionKey]);

  const currentSection = useMemo(
    () => SECTIONS.find(section => section.key === sectionKey) ?? SECTIONS[0],
    [sectionKey],
  );

  const saveNow = useCallback(async (snapshot?: Record<string, unknown>) => {
    if (!hasAdmission || submittedAt || saveMutation.isPending) return null;
    const data = snapshot ?? payloadRef.current;
    setSaveError(null);
    try {
      const result = await saveMutation.mutateAsync({
        sectionKey,
        payload: data,
        expectedVersion: versionRef.current,
      });
      setVersion(result.version);
      versionRef.current = result.version;
      const currentJson = JSON.stringify(payloadRef.current);
      if (currentJson === JSON.stringify(data)) setDirty(false);
      return result;
    } catch (error) {
      setSaveError(errorMessage(error));
      return null;
    }
  }, [hasAdmission, saveMutation, sectionKey, submittedAt]);

  useEffect(() => {
    if (!dirty || !hasAdmission || submittedAt || saveMutation.isPending) return;
    const snapshot = payload;
    const timer = window.setTimeout(() => {
      void saveNow(snapshot);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [dirty, hasAdmission, payload, saveMutation.isPending, saveNow, submittedAt]);

  const selectSection = async (next: SectionKey) => {
    if (next === sectionKey || saveMutation.isPending || submitMutation.isPending) return;
    if (dirty && !submittedAt) {
      const saved = await saveNow(payloadRef.current);
      if (!saved) return;
    }
    setSectionKey(next);
    setPayload({});
    setVersion(undefined);
    setSubmittedAt(null);
    setDirty(false);
  };

  const updateField = (name: string, value: string) => {
    if (submittedAt) return;
    setPayload(current => ({ ...current, [name]: value }));
    setDirty(true);
    setSaveError(null);
  };

  const activateAdmission = async () => {
    try {
      await grantMutation.mutateAsync({});
      await utils.ownerAdmission.status.invalidate();
    } catch {
      // Error is rendered from grantMutation below.
    }
  };

  const submitCurrent = async () => {
    let currentVersion = versionRef.current;
    if (dirty || currentVersion === undefined) {
      const saved = await saveNow(payloadRef.current);
      if (!saved) return;
      currentVersion = saved.version;
    }
    if (currentVersion === undefined) return;
    try {
      const submitted = await submitMutation.mutateAsync({
        sectionKey,
        version: currentVersion,
      });
      setSubmittedAt(submitted.submittedAt);
      setDirty(false);
      await utils.ownerAdmission.loadDraft.invalidate({ sectionKey });
      if (sectionKey === "business_profile") {
        await autoConfigureMutation.mutateAsync();
        await Promise.all([
          utils.modules.current.invalidate(),
          utils.sectorTemplateSetup.current.invalidate(),
        ]);
        navigate("/", { replace: true });
      }
    } catch (error) {
      setSaveError(errorMessage(error));
    }
  };

  if (admissionQuery.isLoading) {
    return (
      <div className="flex min-h-[420px] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (admissionQuery.isError) {
    return (
      <main className="p-4 md:p-8" dir="rtl">
        <section className="mx-auto max-w-3xl rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <AlertTriangle className="mx-auto h-7 w-7 text-red-600" />
          <h1 className="mt-3 font-bold text-red-900">تعذر التحقق من بوابة قبول بيانات المالك</h1>
          <p className="mt-2 text-sm text-red-700">لم يتم إرسال أو حفظ أي بيانات.</p>
          <button type="button" onClick={() => admissionQuery.refetch()} className="mt-4 rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white">
            إعادة المحاولة
          </button>
        </section>
      </main>
    );
  }

  if (!hasAdmission) {
    return (
      <main className="min-h-screen bg-slate-950 p-4 text-white md:p-8" dir="rtl">
        <section className="mx-auto max-w-3xl space-y-5">
          <header className="rounded-2xl border border-blue-500/25 bg-gradient-to-br from-blue-950 to-slate-900 p-6">
            <h1 className="text-2xl font-bold">بوابة بيانات المالك</h1>
            <p className="mt-2 text-sm leading-6 text-slate-300">المسار الخادمي مركب، لكن قبول البيانات الحقيقية لهذه الهوية غير مفعل حالياً. لن تقبل الواجهة أي بيانات قبل وجود قبول نشط.</p>
          </header>
          <section className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5">
            <div className="flex gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
              <div>
                <h2 className="font-bold text-amber-100">OWNER_REAL_DATA_ADMISSION مغلق</h2>
                <p className="mt-1 text-sm leading-6 text-amber-50/80">مالك المنصة يستطيع إصدار قبول مؤقت للحساب الحالي. المستخدم العادي لا يستطيع منح نفسه هذه الصلاحية.</p>
              </div>
            </div>
            <button
              type="button"
              disabled={grantMutation.isPending}
              onClick={activateAdmission}
              className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
            >
              {grantMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              تفعيل قبول بيانات المالك للحساب الحالي
            </button>
            {grantMutation.isError && (
              <p className="mt-3 text-sm text-red-200">{errorMessage(grantMutation.error)}</p>
            )}
          </section>
          <button type="button" onClick={() => navigate("/")} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-800 px-4 py-2.5 text-sm font-bold">
            العودة إلى HRB <ArrowLeft size={17} />
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 p-4 md:p-8" dir="rtl">
      <section className="mx-auto max-w-6xl space-y-5">
        <header className="rounded-2xl border border-emerald-100 bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-4 md:flex-row md:items-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div className="flex-1">
              <p className="text-xs font-semibold text-emerald-700">تهيئة مؤسستك</p>
              <h1 className="text-2xl font-bold text-slate-950">بيانات المؤسسة والعمل</h1>
              <p className="mt-1 text-sm leading-6 text-slate-500">أدخل اسم المؤسسة ووصف عملها. بعد الاعتماد تجهز HRB خدماتك تلقائياً دون أن تختار قطاعاً أو قالباً.</p>
            </div>
            <div className="rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-500">
              ينتهي القبول: {admissionQuery.data?.expiresAt ? new Date(admissionQuery.data.expiresAt).toLocaleString("ar-SA") : "—"}
            </div>
          </div>
        </header>

        <div className="grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            {SECTIONS.map(section => {
              const Icon = section.icon;
              const active = section.key === sectionKey;
              return (
                <button
                  key={section.key}
                  type="button"
                  onClick={() => void selectSection(section.key)}
                  disabled={saveMutation.isPending || submitMutation.isPending}
                  className={`flex w-full items-start gap-3 rounded-xl p-3 text-right transition ${active ? "bg-blue-50 text-blue-900" : "text-slate-700 hover:bg-slate-50"}`}
                >
                  <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${active ? "text-blue-600" : "text-slate-400"}`} />
                  <span>
                    <span className="block text-sm font-bold">{section.label}</span>
                    <span className="mt-0.5 block text-xs leading-5 text-slate-500">{section.description}</span>
                  </span>
                </button>
              );
            })}
          </aside>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-slate-950">{currentSection.label}</h2>
                <p className="mt-1 text-sm text-slate-500">{currentSection.description}</p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                {draftQuery.isLoading && <span className="inline-flex items-center gap-1 text-slate-500"><Loader2 className="h-3.5 w-3.5 animate-spin" /> تحميل</span>}
                {saveMutation.isPending && <span className="inline-flex items-center gap-1 text-blue-700"><Loader2 className="h-3.5 w-3.5 animate-spin" /> جارٍ الحفظ</span>}
                {!saveMutation.isPending && dirty && <span className="text-amber-700">تغييرات غير محفوظة</span>}
                {!saveMutation.isPending && !dirty && version !== undefined && !submittedAt && <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" /> محفوظ · v{version}</span>}
                {submittedAt && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 font-semibold text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" /> تم الإرسال</span>}
              </div>
            </div>

            {draftQuery.isError ? (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{errorMessage(draftQuery.error)}</div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {currentSection.fields.map(field => (
                  <label key={field.name} className="block">
                    <span className="mb-1.5 block text-sm font-semibold text-slate-700">{field.label}</span>
                    {field.type === "textarea" ? (
                      <textarea
                        dir={field.dir ?? "rtl"}
                        value={String(payload[field.name] ?? "")}
                        placeholder={field.placeholder}
                        disabled={Boolean(submittedAt) || draftQuery.isLoading}
                        onChange={event => updateField(field.name, event.target.value)}
                        onBlur={() => { if (dirty) void saveNow(payloadRef.current); }}
                        rows={4}
                        className="w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100"
                      />
                    ) : (
                      <input
                        type={field.type ?? "text"}
                        dir={field.dir ?? "rtl"}
                        value={String(payload[field.name] ?? "")}
                        placeholder={field.placeholder}
                        disabled={Boolean(submittedAt) || draftQuery.isLoading}
                        onChange={event => updateField(field.name, event.target.value)}
                        onBlur={() => { if (dirty) void saveNow(payloadRef.current); }}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100"
                      />
                    )}
                  </label>
                ))}
              </div>
            )}

            {saveError && (
              <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{saveError}</div>
            )}


            <div className="mt-6 flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row">
              <button
                type="button"
                disabled={Boolean(submittedAt) || saveMutation.isPending || draftQuery.isLoading}
                onClick={() => void saveNow(payloadRef.current)}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
              >
                {saveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                حفظ المسودة
              </button>
              <button
                type="button"
                disabled={Boolean(submittedAt) || submitMutation.isPending || autoConfigureMutation.isPending || saveMutation.isPending || draftQuery.isLoading}
                onClick={() => void submitCurrent()}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"
              >
                {submitMutation.isPending || autoConfigureMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileCheck2 className="h-4 w-4" />}
                {sectionKey === "business_profile" ? "اعتماد وتجهيز خدمات المؤسسة" : "اعتماد وإرسال القسم"}
              </button>
              <button type="button" onClick={() => navigate("/")} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700">
                العودة إلى HRB <ArrowLeft className="h-4 w-4" />
              </button>
            </div>
          </section>
        </div>
      </section>
    </main>
  );
}
