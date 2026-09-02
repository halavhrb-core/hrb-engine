import { useMemo, useState } from "react";
import { Bot, Check, ChevronLeft, Gauge, Play, Settings2, ShieldCheck, Sparkles, Users, WalletCards } from "lucide-react";
import { automationPlans, availableActions, quotaPercent, roleExperience, type PortalRole } from "@/domain/automationPlans";

const roleOrder: PortalRole[] = ["platform_owner", "platform_employee", "tenant_owner", "tenant_employee", "tenant_customer"];

export default function AutomationSubscriptionCenter() {
  const [role, setRole] = useState<PortalRole>("tenant_owner");
  const [advanced, setAdvanced] = useState(false);
  const [lastRun, setLastRun] = useState<string | null>(null);
  const plan = automationPlans[0];
  const quota = useMemo(() => ({ monthlyLimit: plan.monthlyActions, monthlyUsed: 126, dailyLimit: plan.dailySafetyLimit, dailyUsed: 8, reserved: 2 }), [plan]);
  const remaining = availableActions(quota);
  const used = quotaPercent(quota);

  const run = () => {
    const key = new Date().toISOString().slice(0, 10) + ":daily-business";
    if (lastRun === key) return;
    setLastRun(key);
  };

  return (
    <main dir="rtl" className="min-h-screen bg-slate-950 text-white">
      <div className="mx-auto max-w-7xl px-4 pb-24 pt-5 sm:px-6 lg:px-8">
        <header className="mb-6 flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-cyan-300">HRB · مركز الأعمال المؤتمت</p>
            <h1 className="mt-1 text-2xl font-black sm:text-3xl">كل عملك الروتيني بضغطة واحدة</h1>
          </div>
          <button onClick={() => setAdvanced(v => !v)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 text-sm">
            <Settings2 className="h-4 w-4" /> {advanced ? "الوضع المبسط" : "إعدادات متقدمة"}
          </button>
        </header>

        <section className="mb-5 overflow-x-auto pb-2" aria-label="اختيار تجربة المستخدم">
          <div className="flex min-w-max gap-2">
            {roleOrder.map(item => (
              <button key={item} onClick={() => setRole(item)} className={`min-h-11 rounded-xl px-4 text-sm font-bold transition ${role === item ? "bg-cyan-400 text-slate-950" : "bg-white/7 text-slate-200"}`}>
                {roleExperience[item].title}
              </button>
            ))}
          </div>
        </section>

        <section className="grid gap-4 lg:grid-cols-[1.35fr_.65fr]">
          <article className="relative overflow-hidden rounded-3xl border border-cyan-400/20 bg-gradient-to-br from-cyan-500/15 via-slate-900 to-blue-600/10 p-5 sm:p-7">
            <div className="absolute -left-12 -top-12 h-44 w-44 rounded-full bg-cyan-400/15 blur-3xl" />
            <div className="relative">
              <div className="mb-5 flex items-center gap-3">
                <div className="rounded-2xl bg-cyan-400 p-3 text-slate-950"><Bot className="h-7 w-7" /></div>
                <div><p className="text-sm text-slate-300">{roleExperience[role].home}</p><h2 className="text-xl font-extrabold">تشغيل أعمال اليوم</h2></div>
              </div>
              <p className="max-w-2xl text-base leading-7 text-slate-300">يجمع الطلبات والتنبيهات والفواتير والمهام المستحقة، ثم ينفذ المسموح تلقائيًا ويعرض ما يحتاج موافقتك فقط.</p>
              <button onClick={run} disabled={Boolean(lastRun)} className="mt-6 flex min-h-14 w-full items-center justify-center gap-3 rounded-2xl bg-cyan-400 px-6 text-lg font-black text-slate-950 shadow-lg shadow-cyan-500/20 disabled:bg-emerald-400 sm:w-auto">
                {lastRun ? <><Check className="h-6 w-6" /> تم تشغيل أعمال اليوم</> : <><Play className="h-6 w-6 fill-current" /> شغّل أعمالي الآن</>}
              </button>
              <p className="mt-3 text-sm text-slate-400">محمي من التكرار: الضغط مرة أخرى لا يستهلك عملية جديدة.</p>
            </div>
          </article>

          <article className="rounded-3xl border border-white/10 bg-white/[.06] p-5">
            <div className="flex items-center justify-between"><span className="text-slate-300">باقة {plan.name}</span><WalletCards className="h-5 w-5 text-cyan-300" /></div>
            <div className="mt-5 flex items-end gap-2"><strong className="text-4xl font-black">{plan.monthlyActions - quota.monthlyUsed}</strong><span className="pb-1 text-slate-400">عملية متبقية هذا الشهر</span></div>
            <div className="mt-5 h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-cyan-400" style={{ width: `${used}%` }} /></div>
            <div className="mt-3 flex justify-between text-sm text-slate-400"><span>اُستخدم {quota.monthlyUsed}</span><span>محجوز {quota.reserved}</span></div>
            <div className="mt-5 rounded-2xl bg-emerald-400/10 p-4 text-sm text-emerald-200"><ShieldCheck className="mb-2 h-5 w-5" />حد الأمان اليومي {plan.dailySafetyLimit} عملية. المتاح اليوم {remaining}. الفشل الفني يعيد الرصيد تلقائيًا.</div>
          </article>
        </section>

        <section className="mt-5 grid gap-4 md:grid-cols-3">
          {[
            { icon: Sparkles, title: "القوالب الجاهزة", text: "اختر النتيجة، والمنصة ترتب الخطوات." },
            { icon: Gauge, title: "حماية الاستهلاك", text: "تنبيه عند 50% و80% و95% وإيقاف آمن عند الحد." },
            { icon: Users, title: roleExperience[role].title, text: roleExperience[role].capabilities.join(" · ") },
          ].map(({ icon: Icon, title, text }) => (
            <article key={title} className="rounded-2xl border border-white/10 bg-white/[.04] p-5">
              <Icon className="h-6 w-6 text-cyan-300" /><h3 className="mt-4 font-extrabold">{title}</h3><p className="mt-2 text-sm leading-6 text-slate-400">{text}</p>
            </article>
          ))}
        </section>

        <section className="mt-5 rounded-3xl border border-white/10 bg-white/[.04] p-5">
          <div className="flex items-center justify-between"><div><p className="text-sm text-cyan-300">الخدمات المشمولة</p><h2 className="text-xl font-extrabold">تعرف بالضبط ماذا تحصل عليه</h2></div><ChevronLeft className="h-5 w-5 text-slate-500" /></div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>{plan.included.map(x => <p key={x} className="mb-3 flex gap-2 text-sm"><Check className="h-5 w-5 shrink-0 text-emerald-400" />{x}</p>)}</div>
            <div>{plan.excluded.map(x => <p key={x} className="mb-3 flex gap-2 text-sm text-slate-400"><span className="text-amber-300">—</span>{x}</p>)}</div>
          </div>
          {advanced && <div className="mt-4 rounded-2xl border border-amber-300/20 bg-amber-300/5 p-4 text-sm leading-6 text-amber-100">الوضع المتقدم يسمح بتعديل الجدولة والحد اليومي وسياسات الموافقة. لا يسمح بتجاوز الحصة أو العزل أو صلاحيات الدور.</div>}
        </section>
      </div>
    </main>
  );
}
