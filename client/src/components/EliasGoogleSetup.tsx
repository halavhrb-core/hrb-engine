import { useEffect, useRef, useState } from "react";

type Setup = "idle" | "checking" | "admin" | "check" | "failed";
const action =
  "flex min-h-11 items-center justify-center rounded-xl bg-slate-800 px-3 text-sm font-bold text-teal-100";
const consoleOrigin = "https://console.cloud.google.com";

export default function EliasGoogleSetup() {
  const [stage, show] = useState<Setup>("idle");
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  async function inspect() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    show("checking");
    const timer = window.setTimeout(() => controller.abort(), 10000);
    try {
      const r = await fetch("/api/auth/owner/google/setup", {
        method: "GET",
        credentials: "same-origin",
        mode: "same-origin",
        redirect: "error",
        cache: "no-store",
        signal: controller.signal,
      });
      const data = r.ok ? await r.json() : undefined;
      if (request.current !== controller || controller.signal.aborted) return;
      show(data?.step === "configure_madar" ? "admin" : data?.step === "review" ? "check" : "failed");
    } catch {
      if (request.current === controller) show("failed");
    } finally {
      window.clearTimeout(timer);
      if (request.current === controller) request.current = null;
    }
  }
  return (
    <details
      className="mt-2 rounded-xl border border-slate-700 px-3"
      onToggle={(event) => {
        if (event.currentTarget.open) void inspect();
        else {
          request.current?.abort();
          request.current = null;
          show("idle");
        }
      }}
    >
      <summary className="min-h-11 cursor-pointer py-2.5 font-bold text-teal-100">ما المطلوب؟</summary>
      <div aria-live="polite" className="space-y-2 pb-3 text-sm leading-6 text-slate-200">
        {stage === "checking" && <p>جارٍ فحص إعداد مَدار…</p>}
        {stage === "failed" && <p>تعذّر التحقق من الإعداد. افتح إلياس بحساب المالك وأعد المحاولة.</p>}
        {stage === "check" && (
          <p>يلزم فحص إعداد الخادم. لا تنشئ سرًا جديدًا. حدّث حالة Google بعد مراجعة الإعداد.</p>
        )}
        {stage === "admin" && (
          <>
            <p>يحتاج مَدار إلى إعداد واحد من مسؤول المشروع قبل أن يظهر زر ربط البريد والملفات.</p>
            <p>
              ١. بالحساب المؤسسي، اختر عميل الويب الذي يبدأ بـ <bdi dir="ltr">933480943206-jpip</bdi>. إذا لم
              يسبق لك حفظ السر، اختر «إضافة سر» وانسخ قيمته الجديدة.
            </p>
            <a
              href={consoleOrigin + "/auth/clients?project=halavhrb&hl=ar"}
              target="_blank"
              rel="noopener noreferrer"
              referrerPolicy="no-referrer"
              className={action}
            >
              فتح إعدادات Google
            </a>
            <p>
              ٢. اختر «إضافة إصدار جديد» في الخزنة والصق القيمة فقط ثم احفظها. إذا سبق حفظها، تجاوز هذه
              الخطوة.
            </p>
            <a
              href={
                consoleOrigin +
                "/security/secret-manager/secret/GOOGLE_CLIENT_SECRET/versions?project=halavhrb&hl=ar"
              }
              target="_blank"
              rel="noopener noreferrer"
              referrerPolicy="no-referrer"
              className={action}
            >
              فتح خزنة مَدار
            </a>
            <p>٣. بعد ربط الخادم بالإصدار المحفوظ، اضغط زر تحديث Google هنا لاختيار خدماتك.</p>
            <p className="text-xs leading-5 text-amber-200">
              لا تحذف سرًا قائمًا أو ترسل قيمته أو صورته في المحادثة. إن وجدت سرّين فتوقّف وراجع مسؤول المشروع.
            </p>
          </>
        )}
      </div>
    </details>
  );
}
