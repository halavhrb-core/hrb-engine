import { Brain, KeyRound, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { useNavigate } from "react-router-dom";

/**
 * Compatibility page for the historical AI-sector deep link.
 *
 * Provider credentials and connection checks must use the tenant-scoped
 * `aiProviders` procedures. This component deliberately does not accept,
 * cache, test, or display API keys in the browser.
 */
export default function AISettingsPage() {
  const navigate = useNavigate();

  return (
    <section className="mx-auto max-w-2xl space-y-5 p-4 md:p-6" dir="rtl">
      <div className="rounded-2xl border border-violet-500/25 bg-violet-500/5 p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white">
            <Brain className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-foreground">حوكمة مزوّدي الذكاء الاصطناعي</h1>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              تُدار إعدادات المزوّدين والمفاتيح المشفّرة وسجل الاستخدام من مساحة المؤسسة المعزولة، لا من المتصفح ولا من مساحة عمل مشتركة.
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card p-5">
        <div className="space-y-4 text-sm leading-6 text-muted-foreground">
          <div className="flex gap-3">
            <KeyRound className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
            <p>لا يُقبل أي مفتاح API أو يُخزّن في المتصفح. مفاتيح المزوّدين تُحفظ فقط عبر طبقة الخادم المشفّرة والمقيدة بالمستأجر.</p>
          </div>
          <div className="flex gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            <p>لا تُرسل محادثات أو بيانات تشغيلية إلى نموذج خارجي من هذه الشاشة قبل وجود مزوّد مهيأ وضوابط الحوكمة المطلوبة.</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate("/settings/ai-providers")}
          className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-violet-700 focus:outline-none focus:ring-2 focus:ring-violet-500/40"
        >
          <SlidersHorizontal size={17} />
          فتح إدارة المزوّدين المحكومة
        </button>
      </div>
    </section>
  );
}
