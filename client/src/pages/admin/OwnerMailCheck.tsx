import { useEffect, useState } from "react";

const whatsappChecks = [
  ["sender", "اعتماد الإرسال ومعرّف الرقم وإصدار واجهة Meta"],
  ["webhook", "إعدادات استقبال الإشعارات من Meta"],
  ["template", "اسم قالب رمز التحقق"],
  ["recipients", "رقم مسموح له باستقبال رسائل الاختبار"],
  ["testMode", "وضع الاختبار"],
] as const;

type WhatsAppCheck = Record<(typeof whatsappChecks)[number][0] | "enabled", boolean>;
type Mail = {
  provider: "resend" | "smtp" | null;
  configured: boolean;
  trialOnly: boolean;
  canTest: boolean;
  whatsapp?: WhatsAppCheck;
};

export function WhatsAppReadiness({ value }: { value: WhatsAppCheck }) {
  return (
    <section className="space-y-3 border-t border-slate-200 pt-4 text-sm leading-6">
      <h3 className="text-base font-bold">تسجيل الدخول عبر واتساب</h3>
      <p role="status" className="text-slate-700">
        {value.enabled === true
          ? "الدخول عبر واتساب مهيّأ للأعضاء العاديين الذين ربطوا أرقامهم. لم يُتحقق من وصول الرمز."
          : "الدخول عبر واتساب متوقف. راجع إعدادات الإرسال وقالب التحقق وحالة التفعيل على الخادم."}
      </p>
      {value.enabled !== true && <ul className="divide-y divide-slate-100">
        {whatsappChecks.map(([key, label]) => (
          <li key={key} className="flex items-center justify-between gap-3 py-2">
            <span>{label}</span>
            <span className={value[key] === true ? "shrink-0 text-emerald-800" : "shrink-0 text-amber-800"}>
              {value[key] === true ? "مُعدّ" : "غير مكتمل"}
            </span>
          </li>
        ))}
      </ul>}
      <p className="text-slate-600">يفحص التحديث إعدادات الخادم فقط. لا يتصل بشركة Meta ولا يرسل رسائل.</p>
    </section>
  );
}

export default function OwnerMailCheck() {
  const [state, setState] = useState<Mail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [result, setResult] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    setState(null);
    setError(false);
    setResult("");
    fetch("/api/auth/owner/mail", { signal: request.signal, credentials: "same-origin", cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw Error();
        const data = await response.json();
        if (typeof data?.configured !== "boolean") throw Error();
        if (!request.signal.aborted) setState(data);
      })
      .catch(() => { if (!request.signal.aborted) setError(true); });
    return () => request.abort();
  }, [attempt]);

  async function test() {
    if (busy || !state?.canTest) return;
    setBusy(true);
    setResult("");
    try {
      const response = await fetch("/api/auth/owner/mail/test", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: "{}", credentials: "same-origin",
      });
      if (response.status === 429) return setResult("انتظر دقيقة قبل إعادة الاختبار.");
      const data = await response.json();
      if (response.status !== 202 || !data?.accepted || !data.receipt) throw Error();
      setResult("قبل المزوّد طلب الإرسال. تحقّق من وصول الرسالة إلى بريدك بمطابقة المرجع " + data.receipt);
    } catch {
      setResult("لم يتأكد قبول الرسالة. راجع إعدادات المرسل والاعتماد قبل المحاولة مجددًا.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-5 space-y-3 rounded-xl border border-slate-200 bg-white p-4 text-slate-900">
      <h3 className="font-bold">بريد تسجيل الدخول</h3>
      <p role="status" className="text-sm leading-7 text-slate-700">
        {error ? "تعذّر فحص البريد في هذه الجلسة." : !state ? "جارٍ فحص إعدادات الخادم…" :
          state.trialOnly ? "المرسل تجريبي ومخصّص لبريد صاحب الحساب. لا يمكنه إرسال رموز للمشتركين." :
          state.configured ? `اكتملت إعدادات ${state.provider === "smtp" ? "SMTP" : "Resend"}. اختبر وصول رسالة إلى بريدك قبل الاعتماد عليها.` :
          "الإرسال غير مهيأ. يحتاج الخادم إلى اعتماد إرسال وعنوان مرسل موثّق لتفعيل رموز المشتركين."}
      </p>
      <div className="flex flex-wrap gap-2">
        {state?.canTest && <button type="button" disabled={busy} onClick={test}
          className="rounded-lg bg-blue-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
          {busy ? "جارٍ الاختبار…" : "إرسال رسالة اختبار إلى بريدي"}
        </button>}
        <button type="button" disabled={busy} onClick={() => setAttempt(n => n + 1)}
          className="rounded-lg border border-blue-200 px-4 py-2 text-sm font-semibold text-blue-800">تحديث حالة البريد وواتساب</button>
      </div>
      {result && <p role="status" className="break-words text-sm leading-6">{result}</p>}
      {state?.whatsapp && <WhatsAppReadiness value={state.whatsapp} />}
    </section>
  );
}
