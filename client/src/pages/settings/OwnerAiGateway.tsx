import { useEffect, useState } from "react";

const messages: Record<string, string> = {
  NOT_CONFIGURED: "لم يضبط الخادم اعتماد Google بعد.",
  AUTH_FAILED: "رفضت Google اعتماد الخادم. راجع صلاحيته.",
  MODEL_UNAVAILABLE: "النموذج المطلوب غير متاح بهذا الاعتماد.",
  RATE_LIMITED: "بلغ المزوّد حد الطلبات. أعد المحاولة لاحقًا.",
  WAIT: "انتظر 30 ثانية بين فحصين.",
};

async function configured(path: string, signal: AbortSignal): Promise<boolean | null> {
  try {
    const r = await fetch(path, { signal, credentials: "same-origin", cache: "no-store" });
    if (!r.ok) return null;
    const data = await r.json();
    return typeof data?.configured === "boolean" ? data.configured : null;
  } catch { return null; }
}

export default function OwnerAiGateway() {
  const [key, setKey] = useState<boolean | null>();
  const [chat, setChat] = useState<boolean | null>();
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    setKey(undefined);
    setChat(undefined);
    setResult("");
    void configured("/api/auth/owner/ai", signal).then(value => { if (!signal.aborted) setKey(value); });
    void configured("/api/owner/chat/status", signal).then(value => { if (!signal.aborted) setChat(value); });
    return () => controller.abort();
  }, [attempt]);

  async function test() {
    if (!key || checking) return;
    setChecking(true);
    setResult("");
    try {
      const response = await fetch("/api/auth/owner/ai/test", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: "{}",
      });
      const data = await response.json();
      if (response.ok && data?.verified === true && data.code === "VERIFIED" && data.receipt) {
        setResult("نجح الاتصال بنموذج " + data.model + ". مرجع الفحص " + data.receipt);
      } else {
        setResult(messages[data?.code] || "لم ينجح التحقق. راجع الجلسة واتصال المزوّد.");
      }
    } catch { setResult("تعذّر الاتصال بالخادم. أعد المحاولة لاحقًا."); }
    finally { setChecking(false); }
  }

  return (
    <main dir="rtl" className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">بوابات الذكاء الاصطناعي</h1>
        <p className="text-sm leading-7">إعدادات مَدار لمالك المنصة. تبقى مفاتيح المنشآت وحساباتها منفصلة.</p>
      </header>
      <section className="rounded-xl border border-slate-200 bg-white p-5 text-slate-900">
        <h2 className="text-xl font-bold" dir="ltr">Google Gemini</h2>
        <p role="status" className="my-3 leading-7">{key === undefined ? "جارٍ قراءة الإعدادات…" :
          key === null ? "تعذّر قراءة إعدادات المالك." : key ? "الاعتماد محفوظ على الخادم. يمكنك اختبار الوصول إلى النموذج الآن." : messages.NOT_CONFIGURED}</p>
        <button type="button" onClick={test} disabled={!key || checking}
          className="rounded-lg bg-blue-800 px-4 py-3 font-semibold text-white disabled:opacity-50">
          {checking ? "جارٍ الاتصال…" : "اختبار اتصال Gemini"}
        </button>
        <p role="status" className="my-3 break-words text-sm font-semibold leading-7" dir="auto">{result}</p>
        <p className="text-sm leading-7 text-slate-600">يقرأ الفحص معلومات النموذج لدى Google دون إرسال محادثات أو ملفات أو طلب توليد. تشغيل محادثات العملاء يحتاج ربطًا منفصلًا.</p>
      </section>
      <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-5 text-slate-900">
        <h2 className="text-lg font-bold">ربط محادثة المالك مع n8n</h2>
        <p role="status" className="leading-7">{chat === undefined ? "جارٍ الفحص…" : chat === null ? "تعذّر فحص الإعدادات." :
          chat ? "إعدادات الربط متوفرة. لم يُختبر تسليم المحادثة." : "الربط غير مفعّل. يحتاج عنوان استقبال آمنًا واعتماد الخادم والسماح بالمعالجة الخارجية."}</p>
        <p className="text-sm text-slate-600">مراقبة جاهزية الموقع في n8n مستقلة عن إرسال المحادثات.</p>
      </section>
      <div className="flex flex-wrap items-center gap-4">
        <button type="button" className="rounded-lg border px-4 py-2" disabled={checking || key === undefined || chat === undefined} onClick={() => setAttempt(n => n + 1)}>تحديث الإعدادات</button>
        <a className="underline" href="/admin/integrations">مركز الربط</a>
        <a className="underline" href="/admin/platform">لوحة المالك</a>
      </div>
    </main>
  );
}
