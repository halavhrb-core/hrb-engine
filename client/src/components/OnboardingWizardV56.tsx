import { useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Building2, ClipboardList, Package, ShieldCheck, ShoppingBag, Truck } from "lucide-react";

const INTAKE_AREAS = [
  { id: "retail", icon: ShoppingBag, label: "التجزئة والسوبرماركت", description: "المنتجات والعملاء والمخزون" },
  { id: "logistics", icon: Truck, label: "اللوجستيات", description: "الشحنات والأسطول والسائقون" },
  { id: "inventory", icon: Package, label: "المستودعات وقطع الغيار", description: "الأصناف والحركات والأصول" },
  { id: "general", icon: Building2, label: "المنشأة العامة", description: "بيانات العمل الأساسية" },
] as const;

/**
 * Compatibility route for the historic universal-intake wizard.
 *
 * The historical component posted tenant data to legacy `/api/v1` endpoints that
 * do not exist in the Node/PostgreSQL platform. This page deliberately accepts
 * no operational data until the server-side, tenant-scoped intake contract and
 * cross-tenant tests are implemented.
 */
export default function OnboardingWizardV56() {
  const navigate = useNavigate();

  return (
    <main className="min-h-screen bg-slate-950 p-4 text-white md:p-8" dir="rtl">
      <section className="mx-auto max-w-3xl space-y-5">
        <header className="rounded-2xl border border-blue-500/25 bg-gradient-to-br from-blue-950 to-slate-900 p-6">
          <div className="flex items-start gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-600"><ClipboardList className="h-6 w-6" /></div>
            <div>
              <h1 className="text-2xl font-bold">بوابة الاستيعاب الموحد</h1>
              <p className="mt-2 text-sm leading-6 text-slate-300">تجهيز البيانات الأولية والاستيعاب الرجعي يجب أن يمران بعقد خادمي معزول بالمستأجر وسجل تدقيق؛ لا تُقبل بياناتك في مسار واجهة غير موثّق.</p>
            </div>
          </div>
        </header>

        <section className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5">
          <div className="flex gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
            <div>
              <h2 className="font-bold text-amber-100">الاستيعاب الآلي غير مفعل حالياً</h2>
              <p className="mt-1 text-sm leading-6 text-amber-50/80">أوقفتُ نموذج الإدخال القديم لأنه كان يرسل إلى واجهات API غير موجودة. لم تُحفظ بيانات، ولم تُنشأ سجلات جزئية أو وهمية.</p>
            </div>
          </div>
        </section>

        <section className="grid gap-3 sm:grid-cols-2">
          {INTAKE_AREAS.map(area => {
            const Icon = area.icon;
            return (
              <article key={area.id} className="rounded-2xl border border-slate-700 bg-slate-900 p-5">
                <Icon className="h-6 w-6 text-blue-300" />
                <h2 className="mt-3 font-bold">{area.label}</h2>
                <p className="mt-1 text-sm text-slate-400">{area.description}</p>
                <span className="mt-4 inline-flex rounded-full bg-slate-800 px-2 py-1 text-xs text-slate-400">يتطلب عقد استيعاب خادمي</span>
              </article>
            );
          })}
        </section>

        <section className="rounded-2xl border border-emerald-500/25 bg-emerald-500/5 p-5 text-sm leading-6 text-slate-300">
          <div className="flex gap-3"><ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" /><p>عند تفعيل هذا المسار سيشمل التحقق من هوية المستأجر، معاينة قبل الكتابة، سجل تغييرات، وإمكانية تصحيح دون حذف قسري. لا تُعطى الواجهة صلاحية تجاوز تلك البوابات.</p></div>
        </section>

        <button type="button" onClick={() => navigate("/hub")} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold transition hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500/40">
          العودة إلى مركز القطاعات <ArrowLeft size={17} />
        </button>
      </section>
    </main>
  );
}
