import { ArrowLeft, Building2, Loader2, LockKeyhole, ShieldCheck } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { trpc } from "@/lib/trpc";

export default function Settings() {
  const navigate = useNavigate();
  const admission = trpc.system.admissionStatus.useQuery(undefined, { retry: 1 });
  const journey = trpc.businessOnboarding.journey.useQuery(undefined, { retry: 1 });

  const loading = admission.isLoading || journey.isLoading;
  const blocked = admission.isError || journey.isError;
  const allowed = admission.data?.allowed === true;

  return (
    <main className="space-y-6 p-4 md:p-6" dir="rtl">
      <header>
        <p className="text-xs font-semibold text-blue-600">إعداد المؤسسة</p>
        <h1 className="mt-1 text-2xl font-bold text-foreground">ابدأ بالإعداد الصحيح</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">لا تعرض هذه الصفحة اسم منشأة أو سجل تجاري أو حالة امتثال أو إعدادات تشغيل ما لم يصدر مصدر خادمي موثق. تجربة المستأجر لا تعني قبول بيانات حقيقية.</p>
      </header>

      {loading ? (
        <section className="flex min-h-40 items-center justify-center rounded-2xl border border-border bg-card"><Loader2 className="h-7 w-7 animate-spin text-primary" /></section>
      ) : blocked ? (
        <section className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">تعذر التحقق من حالة الإعداد. لم يتم حفظ أو إرسال أي بيانات؛ أعد المحاولة لاحقاً.</section>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <div className="flex items-start gap-3"><Building2 className="mt-0.5 h-6 w-6 text-blue-600" /><div><h2 className="font-bold text-foreground">رحلة تفعيل المنشأة</h2><p className="mt-1 text-sm leading-6 text-muted-foreground">ابدأ الدخول والاستكشاف والتجربة وقوالب الأدوار وربط المصادر في رحلة واحدة مقيدة بالمستأجر الحالي.</p></div></div>
            <div className="mt-4 rounded-xl bg-muted/40 p-3 text-sm text-muted-foreground">الحالة الحالية: <span className="font-semibold text-foreground">{String(journey.data?.journey?.activation_status ?? "EXPLORATION")}</span></div>
            <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => navigate("/activation")} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">فتح رحلة التفعيل <ArrowLeft className="h-4 w-4" /></button><button type="button" onClick={() => navigate("/onboarding/data")} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-4 py-2 text-sm font-bold text-foreground hover:bg-muted">إدخال أو نقل البيانات <ArrowLeft className="h-4 w-4" /></button><button type="button" onClick={() => navigate("/owner/connect-source")} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-bold text-blue-800 hover:bg-blue-100">ربط بيانات المالك <ArrowLeft className="h-4 w-4" /></button></div>
          </section>

          <section className={`rounded-2xl border p-5 shadow-sm ${allowed ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"}`}>
            <div className="flex items-start gap-3"><ShieldCheck className={`mt-0.5 h-6 w-6 ${allowed ? "text-emerald-700" : "text-amber-700"}`} /><div><h2 className="font-bold text-foreground">بوابة القبول النظامي للبيانات</h2><p className="mt-1 text-sm leading-6 text-muted-foreground">{allowed ? "تتحقق الواجهات والراوترات من البوابة قبل قبول البيانات التي تخضع لها." : "مقفلة حتى تكتمل متطلبات التحقق والخصوصية والعزل والإقامة والاشتراك النظامية."}</p></div></div>
            {!allowed && admission.data?.reasonCodes.length ? <div className="mt-4 flex flex-wrap gap-2">{admission.data.reasonCodes.map(reason => <span key={reason} className="rounded-full bg-white/70 px-2.5 py-1 font-mono text-xs text-amber-900">{reason}</span>)}</div> : null}
          </section>

          <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <div className="flex items-start gap-3"><LockKeyhole className="mt-0.5 h-6 w-6 text-slate-600" /><div><h2 className="font-bold text-foreground">التكاملات والمصادر</h2><p className="mt-1 text-sm leading-6 text-muted-foreground">كل مصدر يبدأ بالقراءة فقط ثم لقطة خام وخريطة وتجربة جافة ومراجعة وتسوية. لا توجد كتابة عكسية أو اعتماد مخزن في المتصفح.</p></div></div>
            <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => navigate("/activation")} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-4 py-2 text-sm font-bold text-foreground hover:bg-muted">راجع خطة الربط <ArrowLeft className="h-4 w-4" /></button><button type="button" onClick={() => navigate("/owner/operational-events")} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-bold text-blue-800 hover:bg-blue-100">الكاشير والكاميرات والحساسات <ArrowLeft className="h-4 w-4" /></button><button type="button" onClick={() => navigate("/owner/connector-catalog")} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-bold text-slate-800 hover:bg-slate-100">كتالوج خدمات المالك <ArrowLeft className="h-4 w-4" /></button></div>
          </section>
        </div>
      )}
    </main>
  );
}
