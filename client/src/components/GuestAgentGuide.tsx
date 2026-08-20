import { useState } from "react";
import {
  ArrowLeft,
  BrainCircuit,
  Factory,
  Leaf,
  PackageSearch,
  ShoppingCart,
  Sparkles,
  Truck,
} from "lucide-react";

const AGENTS = [
  {
    id: "spare_parts",
    name: "وكيل قطع الغيار",
    icon: PackageSearch,
    tone: "bg-orange-500",
    summary: "يرتب أسئلة المخزون والطلبات والقطع الراكدة قبل أن تدخل أي بيانات تشغيلية.",
    value: "يحوّل سؤال مثل: ما الذي يجب مراجعته هذا الأسبوع؟ إلى قائمة فحص قابلة للتنفيذ، ثم يتصل ببيانات منشأتك فقط بعد اعتمادك.",
    example: "ابدأ بطلب: كيف أرتب أولويات القطع الراكدة؟",
  },
  {
    id: "retail",
    name: "وكيل السوبرماركت",
    icon: ShoppingCart,
    tone: "bg-emerald-600",
    summary: "يشرح دورة الكاشير والعروض والمخزون والمشتريات بلغة تشغيلية بسيطة.",
    value: "يعرض نماذج أسئلة للمبيعات والمخزون دون الاطلاع على أي بيانات متجر حتى يتم ربطه صراحةً بمستأجرك.",
    example: "ابدأ بطلب: ما لوحة المتابعة اليومية للفرع؟",
  },
  {
    id: "logistics",
    name: "وكيل اللوجستيات",
    icon: Truck,
    tone: "bg-blue-600",
    summary: "يرشدك إلى الشحنات والرحلات والأسطول والموردين كرحلة تشغيل واحدة.",
    value: "يقترح مؤشرات جاهزية وآليات تحقق قبل وصل المركبات أو الموردين أو أي خدمة خارجية.",
    example: "ابدأ بطلب: ما أول مؤشرات رحلة التوزيع؟",
  },
  {
    id: "manufacturing",
    name: "وكيل التصنيع والتوزيع",
    icon: Factory,
    tone: "bg-violet-600",
    summary: "يوضح كيف ترتبط المنتجات ودفعات الإنتاج والمندوبون والتوزيع دون استبدال نظامك الحالي.",
    value: "يساعدك على تجهيز خريطة الاستقبال من النظام المحاسبي أو التشغيلي الحالي أولًا، ثم يوضح القيمة قبل الربط.",
    example: "ابدأ بطلب: كيف أهيئ دفعات الإنتاج للاستقبال؟",
  },
  {
    id: "agriculture",
    name: "وكيل المزارع",
    icon: Leaf,
    tone: "bg-lime-600",
    summary: "ينظم أسئلة الحقول والدورات والمحاصيل والري والمصاريف الموسمية ضمن إطار قرار واضح.",
    value: "يقدم قائمة إعداد للبيانات الزراعية والقرارات الموسمية، ولا يدّعي توصية زراعية نهائية دون بيانات موثقة ومراجعة بشرية.",
    example: "ابدأ بطلب: ما بيانات الحقل التي أجهزها قبل الموسم؟",
  },
] as const;

export default function GuestAgentGuide({ onSignIn }: { onSignIn: () => void }) {
  const [selectedId, setSelectedId] = useState<(typeof AGENTS)[number]["id"]>("spare_parts");
  const selected = AGENTS.find(agent => agent.id === selectedId) ?? AGENTS[0];
  const SelectedIcon = selected.icon;

  return (
    <section className="mx-auto max-w-7xl px-5 pb-20 sm:px-6" aria-labelledby="guest-agent-guide">
      <div className="overflow-hidden rounded-[2rem] border border-slate-200 bg-slate-950 text-white shadow-2xl shadow-slate-900/10">
        <div className="grid gap-0 lg:grid-cols-[0.94fr_1.06fr]">
          <div className="border-b border-white/10 p-6 sm:p-8 lg:border-b-0 lg:border-l">
            <div className="inline-flex items-center gap-2 rounded-full border border-cyan-300/30 bg-cyan-300/10 px-3 py-1.5 text-xs font-bold text-cyan-100">
              <Sparkles className="size-3.5" /> تجربة عامة بلا بيانات منشأة
            </div>
            <h2 id="guest-agent-guide" className="mt-4 text-2xl font-black leading-tight sm:text-3xl">اعرف ما يقدمه كل وكيل قبل الاشتراك</h2>
            <p className="mt-3 max-w-xl text-sm leading-7 text-slate-300">هذه مساحة إرشاد عامة. لا تحتاج إدخال سجل تجاري أو مخزون أو بيانات شخصية كي ترى المجالات التي تغطيها المنصة. عند التسجيل، يظل كل وكيل مقيدًا بمصادر منشأتك الموثقة فقط.</p>
            <div className="mt-6 space-y-2">
              {AGENTS.map(agent => {
                const Icon = agent.icon;
                const active = agent.id === selected.id;
                return (
                  <button
                    key={agent.id}
                    type="button"
                    onClick={() => setSelectedId(agent.id)}
                    className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-right transition ${active ? "border-cyan-300/60 bg-white/10" : "border-white/10 bg-white/[0.03] hover:bg-white/[0.07]"}`}
                  >
                    <span className={`grid size-9 shrink-0 place-items-center rounded-xl text-white ${agent.tone}`}><Icon className="size-4" /></span>
                    <span className="min-w-0 flex-1"><span className="block text-sm font-bold">{agent.name}</span><span className="mt-0.5 block truncate text-xs text-slate-400">{agent.summary}</span></span>
                    <ArrowLeft className={`size-4 transition ${active ? "text-cyan-200" : "text-slate-500"}`} />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col justify-between p-6 sm:p-8">
            <div>
              <div className="flex items-center gap-3"><span className={`grid size-12 place-items-center rounded-2xl ${selected.tone}`}><SelectedIcon className="size-6" /></span><div><p className="text-xs font-bold text-cyan-200">وكيل تخصصي مقيد بالقطاع</p><h3 className="text-xl font-black">{selected.name}</h3></div></div>
              <p className="mt-6 text-lg font-bold leading-8 text-white">{selected.summary}</p>
              <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.04] p-4"><p className="text-xs font-bold text-cyan-200">كيف يفيدك؟</p><p className="mt-2 text-sm leading-7 text-slate-200">{selected.value}</p></div>
              <div className="mt-4 flex items-start gap-2 text-sm text-slate-300"><BrainCircuit className="mt-0.5 size-4 shrink-0 text-cyan-200" /><span>{selected.example}</span></div>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-3"><button type="button" onClick={onSignIn} className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-black text-slate-950 transition hover:bg-cyan-50">ابدأ التجربة المجانية <ArrowLeft className="size-4" /></button><a href="/privacy" className="text-xs font-semibold text-slate-300 underline decoration-slate-500 underline-offset-4 hover:text-white">سياسة الخصوصية والقبول</a></div>
          </div>
        </div>
      </div>
    </section>
  );
}
