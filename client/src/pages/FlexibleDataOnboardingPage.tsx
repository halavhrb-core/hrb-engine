import { useState } from "react";
import {
  ArrowLeft,
  Box,
  ClipboardPenLine,
  Loader2,
  PackagePlus,
  UploadCloud,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { trpc } from "@/lib/trpc";

type Mode = "CREATE_FROM_ZERO" | "GUIDED_STOCK_FILL" | "SMART_MIGRATION_LAYER";
type Sector = "SPARE_PARTS" | "GROCERY" | "GENERIC_INVENTORY";
const modes: Array<{
  id: Mode;
  title: string;
  description: string;
  icon: typeof Box;
}> = [
  {
    id: "CREATE_FROM_ZERO",
    title: "ابدأ من الصفر",
    description: "اختر قطاعك وهيكل العمل ثم جهز الكتالوج والمخزون تدريجياً.",
    icon: PackagePlus,
  },
  {
    id: "GUIDED_STOCK_FILL",
    title: "أدخل مخزوني الآن",
    description: "افتح شاشة الأصناف وأضف أول صنف ثم سجّل حركة المخزون.",
    icon: ClipboardPenLine,
  },
  {
    id: "SMART_MIGRATION_LAYER",
    title: "انقل بياناتي الحالية",
    description:
      "راجع مصادر البيانات واختر طريقة الربط المتاحة لمنشأتك قبل نقل أي سجل.",
    icon: UploadCloud,
  },
];
function destination(mode: Mode, sector: Sector) {
  if (mode === "CREATE_FROM_ZERO")
    return { url: "/onboarding", label: "اختيار قالب المنشأة" };
  if (mode === "SMART_MIGRATION_LAYER")
    return { url: "/integrations", label: "مراجعة خيارات الربط" };
  return {
    url:
      sector === "SPARE_PARTS" ? "/inventory/spare-parts" : "/inventory/items",
    label: sector === "SPARE_PARTS" ? "إضافة أول قطعة" : "إضافة أول صنف",
  };
}

export default function FlexibleDataOnboardingPage() {
  const navigate = useNavigate();
  const [selected, setSelected] = useState<Mode>("CREATE_FROM_ZERO");
  const [sector, setSector] = useState<Sector>("GROCERY");
  const [notice, setNotice] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const next = destination(selected, sector);
  const start = trpc.flexibleOnboarding.start.useMutation();
  const clear = () => {
    setNotice(null);
    setSaved(false);
  };
  const direct = sector === "GENERIC_INVENTORY";
  const startJourney = async () => {
    if (start.isPending) return;
    // The general inventory has its own guarded editor, with no sector batch.
    if (direct || saved) return navigate(next.url);
    setNotice(null);
    try {
      // One first-use plan per tenant, method and sector, even after a lost response.
      const result = await start.mutateAsync({
        mode: selected,
        sector,
        idempotencyKey: ["first-setup-v1", selected, sector].join("/"),
      });
      setSaved(true);
      setNotice(
        result.idempotent
          ? "استأنفنا خطة المنشأة المحفوظة."
          : "حفظنا خطة المنشأة. انتقل إلى الخطوة التالية."
      );
    } catch (error) {
      const code = (error as { data?: { code?: string } })?.data?.code;
      setNotice(
        code === "FORBIDDEN"
          ? "يتولى مسؤول المنشأة بدء الخطة."
          : code === "PRECONDITION_FAILED"
            ? "راجع حالة اعتماد المنشأة أولًا."
            : code === "CONFLICT"
              ? "للمنشأة خطة سابقة. راجع حالة الإعداد قبل المحاولة مجددًا."
              : "تعذّر تأكيد حفظ الخطة. يمكنك إعادة المحاولة بأمان."
      );
    }
  };
  return (
    <main className="min-h-screen bg-slate-50 p-4 md:p-8" dir="rtl">
      <section className="mx-auto max-w-5xl space-y-5">
        <header className="rounded-2xl bg-gradient-to-br from-blue-950 to-slate-900 p-5 text-white md:p-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-blue-200">
                إعداد بيانات المنشأة
              </p>
              <h1 className="mt-1 text-2xl font-bold md:text-3xl">
                كيف تريد البدء؟
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-200">
                اختر الطريقة المناسبة لك. ستصل جميعها إلى بيانات مؤسستك نفسها،
                ولا ننشئ مخزوناً أو أرصدة أو اتصالات افتراضية.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate("/activation")}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/20 px-4 py-2 text-sm font-bold hover:bg-white/10"
            >
              رحلة التفعيل <ArrowLeft className="h-4 w-4" />
            </button>
          </div>
        </header>
        {notice && (
          <section
            role="status"
            className="rounded-xl border border-slate-200 bg-white p-4 text-sm leading-6 text-slate-800"
          >
            {notice}
          </section>
        )}
        <section className="grid gap-4 md:grid-cols-3">
          {modes.map(item => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={selected === item.id}
                disabled={start.isPending}
                onClick={() => {
                  clear();
                  setSelected(item.id);
                }}
                className={`rounded-2xl border p-5 text-right transition ${selected === item.id ? "border-blue-500 bg-blue-50 shadow-sm" : "border-slate-200 bg-white hover:border-blue-200"}`}
              >
                <Icon className="h-7 w-7 text-blue-600" />
                <h2 className="mt-4 font-bold text-slate-950">{item.title}</h2>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  {item.description}
                </p>
              </button>
            );
          })}
        </section>
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-bold text-slate-950">خطوة واحدة الآن</h2>
          <p className="mt-1 text-sm text-slate-600">
            اختر طبيعة الأصناف فقط. بقية الخيارات تظهر عند الحاجة ولا تحتاج
            بيانات شركة أو مصدر في هذه الصفحة.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <label className="text-sm font-medium text-slate-700">
              نوع النشاط
              <select
                value={sector}
                disabled={start.isPending}
                onChange={event => {
                  clear();
                  setSector(event.target.value as Sector);
                }}
                className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-200 px-3"
              >
                <option value="GROCERY">سوبرماركت وبقالة</option>
                <option value="SPARE_PARTS">قطع غيار</option>
                <option value="GENERIC_INVENTORY">مخزون عام</option>
              </select>
            </label>
            <div className="sm:col-span-2 rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600">
              {direct
                ? "يفتح المخزون العام مسار الإعداد مباشرة. لن يُنشأ أي صنف أو رصيد تلقائيًا."
                : "حفظ الخطة لا يضيف أصنافًا أو أرصدة ولا ينقل ملفات. راجع البيانات في الخطوة التالية."}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void startJourney()}
            disabled={start.isPending}
            className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-sm font-bold text-white disabled:opacity-60"
          >
            {start.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            {direct || saved ? next.label : "ابدأ بهذه الطريقة"}
          </button>
          {notice && !saved && (
            <button
              type="button"
              className="mr-3 min-h-11 text-sm text-blue-800 underline"
              onClick={() => navigate("/activation")}
            >
              مراجعة التفعيل
            </button>
          )}
        </section>
      </section>
    </main>
  );
}
