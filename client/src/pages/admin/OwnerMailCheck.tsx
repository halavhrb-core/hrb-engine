import { useEffect, useState } from "react";

type Mail = { provider: "resend" | "smtp" | null; configured: boolean; trialOnly: boolean; canTest: boolean };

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
          className="rounded-lg border border-blue-200 px-4 py-2 text-sm font-semibold text-blue-800">تحديث حالة البريد</button>
      </div>
      {result && <p role="status" className="break-words text-sm leading-6">{result}</p>}
    </section>
  );
}
