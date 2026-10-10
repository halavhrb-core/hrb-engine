import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowLeft, Building2, CheckCircle2, Loader2, Save } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import {
  isBusinessActivityId,
  type BusinessActivityId,
} from "@shared/business-activities";

type Composition = {
  templateId: BusinessActivityId | null;
  businessSize: "MICRO" | "SMALL" | "MEDIUM" | "ENTERPRISE";
  branchModel: "SINGLE" | "MULTI_BRANCH";
  warehouseModel: "NONE" | "SINGLE" | "CENTRAL_AND_BRANCH";
  posEnabled: boolean;
  accountingEnabled: boolean;
  deliveryEnabled: boolean;
  fleetEnabled: boolean;
  hrEnabled: boolean;
  complianceEnabled: boolean;
};

const initial: Composition = {
  templateId: null,
  businessSize: "SMALL",
  branchModel: "SINGLE",
  warehouseModel: "SINGLE",
  posEnabled: true,
  accountingEnabled: true,
  deliveryEnabled: false,
  fleetEnabled: false,
  hrEnabled: true,
  complianceEnabled: true,
};

function errorText(error: unknown) {
  const message = error && typeof error === "object" && "message" in error
    ? String((error as { message?: unknown }).message ?? "")
    : "";
  if (message.includes("TEMPLATE_CHANGE_REQUIRES_PLATFORM_OWNER")) {
    return "تغيير نشاط المؤسسة بعد اعتماده يحتاج موافقة مالك منصة HRB.";
  }
  if (message.includes("SERVICE_EXPANSION_REQUIRES_PLATFORM_OWNER")) {
    return "إضافة خدمة خارج النشاط المعتمد تحتاج موافقة مالك منصة HRB.";
  }
  return message || "تعذر إكمال العملية";
}

export default function SectorTemplateSetupPage() {
  const navigate = useNavigate();
  const utils = trpc.useUtils();
  const [composition, setComposition] = useState<Composition>(initial);
  const [notice, setNotice] = useState<string | null>(null);
  const catalog = trpc.sectorTemplateSetup.catalog.useQuery(undefined, { retry: 1 });
  const current = trpc.sectorTemplateSetup.current.useQuery(undefined, { retry: 1 });
  const saveDraft = trpc.sectorTemplateSetup.saveDraft.useMutation();
  const applyDraft = trpc.sectorTemplateSetup.applyDraft.useMutation();

  const savedConfig = current.data?.config as {
    template_id?: unknown;
    composition?: unknown;
  } | null | undefined;

  const configuredBusinessActivityId = isBusinessActivityId(savedConfig?.template_id)
    ? savedConfig.template_id
    : null;
  const savedComposition = savedConfig?.composition && typeof savedConfig.composition === "object"
    ? savedConfig.composition as Partial<Composition>
    : null;

  useEffect(() => {
    if (!configuredBusinessActivityId || !savedComposition) return;
    setComposition(value => ({
      ...value,
      ...savedComposition,
      templateId: configuredBusinessActivityId,
    }));
  }, [configuredBusinessActivityId, savedComposition]);

  const visibleTemplates = useMemo(
    () => configuredBusinessActivityId
      ? (catalog.data?.templates ?? []).filter(template => template.id === configuredBusinessActivityId)
      : (catalog.data?.templates ?? []),
    [catalog.data, configuredBusinessActivityId],
  );

  const selected = useMemo(
    () => composition.templateId
      ? visibleTemplates.find(template => template.id === composition.templateId) ?? null
      : null,
    [composition.templateId, visibleTemplates],
  );

  const refresh = async () => Promise.all([
    utils.sectorTemplateSetup.current.invalidate(),
    utils.sectorTemplateSetup.preview.invalidate(),
    utils.modules.current.invalidate(),
  ]);

  const saveAndContinue = async () => {
    setNotice(null);
    const templateId = composition.templateId;
    if (!templateId) {
      setNotice("اختر نشاط مؤسستك أولاً.");
      return;
    }
    try {
      await saveDraft.mutateAsync({ ...composition, templateId });
      await applyDraft.mutateAsync();
      await refresh();
      navigate("/", { replace: true });
    } catch (error) {
      setNotice(errorText(error));
    }
  };

  if (catalog.isLoading || current.isLoading) {
    return <div className="flex min-h-[420px] items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>;
  }

  if (catalog.isError || current.isError) {
    return (
      <main className="p-4 md:p-8" dir="rtl">
        <section className="mx-auto max-w-2xl rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-red-600" />
          <h1 className="mt-3 font-bold text-red-900">تعذر تحميل قائمة الأنشطة</h1>
          <p className="mt-2 text-sm text-red-700">لم يتم اعتماد أي نشاط أو تغيير أي خدمة.</p>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 p-4 md:p-8" dir="rtl">
      <section className="mx-auto max-w-5xl space-y-5">
        <header className="rounded-3xl bg-slate-950 p-6 text-white md:p-8">
          <div className="flex items-start gap-4">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-blue-600"><Building2 className="h-6 w-6" /></span>
            <div>
              <p className="text-xs font-bold text-blue-200">تجهيز مؤسستك</p>
              <h1 className="mt-2 text-2xl font-black md:text-3xl">{configuredBusinessActivityId ? "نشاط مؤسستك" : "ما هو نشاط مؤسستك؟"}</h1>
              <p className="mt-2 max-w-2xl text-sm leading-7 text-slate-200">
                اختر نشاطك فقط. بعد الاعتماد ستعرض HRB الخدمات التي تخدم هذا النشاط دون إظهار بقية القطاعات أو التفاصيل التقنية.
              </p>
            </div>
          </div>
        </header>

        {notice ? <section className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{notice}</section> : null}

        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visibleTemplates.map(template => (
            <button
              key={template.id}
              type="button"
              disabled={Boolean(configuredBusinessActivityId)}
              onClick={() => setComposition(value => ({ ...value, templateId: template.id as BusinessActivityId }))}
              className={`rounded-2xl border p-5 text-right transition ${composition.templateId === template.id ? "border-blue-500 bg-blue-50 shadow-sm" : "border-slate-200 bg-white hover:border-blue-200"} disabled:cursor-default disabled:opacity-100`}
            >
              <p className="text-xs font-bold text-slate-500">{configuredBusinessActivityId ? "النشاط المعتمد" : "اختر النشاط"}</p>
              <h2 className="mt-2 text-lg font-black text-slate-950">{template.labelAr}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">{template.descriptionAr}</p>
              {composition.templateId === template.id ? <p className="mt-4 inline-flex items-center gap-1 text-xs font-bold text-blue-700"><CheckCircle2 className="h-4 w-4" /> محدد</p> : null}
            </button>
          ))}
        </section>

        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
          <h2 className="font-black text-slate-950">معلومات تساعد HRB على ترتيب واجهتك</h2>
          <p className="mt-1 text-sm leading-6 text-slate-600">لا تُظهر هذه الاختيارات خدمات إضافية؛ تستخدم فقط لترتيب ما يلزم نشاطك.</p>

          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            <label className="text-sm font-semibold text-slate-700">
              حجم المؤسسة
              <select
                value={composition.businessSize}
                disabled={Boolean(configuredBusinessActivityId)}
                onChange={event => setComposition(value => ({ ...value, businessSize: event.target.value as Composition["businessSize"] }))}
                className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-200 px-3"
              >
                <option value="MICRO">متناهية الصغر</option>
                <option value="SMALL">صغيرة</option>
                <option value="MEDIUM">متوسطة</option>
                <option value="ENTERPRISE">كبيرة</option>
              </select>
            </label>

            <label className="text-sm font-semibold text-slate-700">
              الفروع
              <select
                value={composition.branchModel}
                disabled={Boolean(configuredBusinessActivityId)}
                onChange={event => setComposition(value => ({ ...value, branchModel: event.target.value as Composition["branchModel"] }))}
                className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-200 px-3"
              >
                <option value="SINGLE">فرع واحد</option>
                <option value="MULTI_BRANCH">أكثر من فرع</option>
              </select>
            </label>

            <label className="text-sm font-semibold text-slate-700">
              المستودعات
              <select
                value={composition.warehouseModel}
                disabled={Boolean(configuredBusinessActivityId)}
                onChange={event => setComposition(value => ({ ...value, warehouseModel: event.target.value as Composition["warehouseModel"] }))}
                className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-200 px-3"
              >
                <option value="NONE">لا يوجد</option>
                <option value="SINGLE">مستودع واحد</option>
                <option value="CENTRAL_AND_BRANCH">مركزي وفروع</option>
              </select>
            </label>
          </div>

          <div className="mt-6 rounded-2xl bg-slate-50 p-4">
            <p className="text-xs font-bold text-slate-500">النتيجة بعد الاعتماد</p>
            <p className="mt-2 font-black text-slate-950">{selected?.labelAr ?? "نشاط المؤسسة"}</p>
            <p className="mt-1 text-sm leading-6 text-slate-600">ستنتقل إلى واجهة المؤسسة، وستظهر لك الخدمات المرتبطة بهذا النشاط فقط وفق صلاحيات حسابك.</p>
          </div>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            {configuredBusinessActivityId ? (
              <button type="button" onClick={() => navigate("/")} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white">
                العودة إلى خدماتي <ArrowLeft className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void saveAndContinue()}
                disabled={!composition.templateId || saveDraft.isPending || applyDraft.isPending}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-bold text-white disabled:opacity-60"
              >
                {saveDraft.isPending || applyDraft.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                اعتماد النشاط وإظهار خدماتي
              </button>
            )}
          </div>
        </section>
      </section>
    </main>
  );
}
