import { useEffect, useRef, useState } from "react";
import "@n8n/chat/style.css";
import { Button } from "@/components/ui/button";

export default function OwnerN8nChat() {
  const target = useRef<HTMLDivElement>(null);
  const [configuration, setConfiguration] = useState<{
    configured: boolean;
    streaming: boolean;
  } | null>(null);
  const [error, setError] = useState("");
  const [started, setStarted] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/owner/chat/status", {
      credentials: "same-origin",
      signal: controller.signal,
    })
      .then(async response => {
        if (!response.ok) throw new Error("STATUS_UNAVAILABLE");
        const data = await response.json();
        setConfiguration({
          configured: data.configured === true,
          streaming: data.streaming === true,
        });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError("تعذّر التحقق من اتصال المساعد. أعد تحميل الصفحة للمحاولة.");
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!started || !configuration?.configured || !target.current) return;
    let disposed = false;
    let chat: { unmount: () => void } | undefined;
    void import("@n8n/chat")
      .then(({ createChat }) => {
        if (disposed || !target.current) return;
        chat = createChat({
          target: target.current,
          webhookUrl: "/api/owner/chat",
          webhookConfig: { method: "POST" },
          mode: "fullscreen",
          loadPreviousSession: true,
          enableStreaming: configuration.streaming,
          allowFileUploads: false,
          initialMessages: [
            "مرحباً، اكتب المهمة التي تريد من وكلاء HRB مساعدتك فيها.",
          ],
          metadata: { externalProcessingApproved: true },
          i18n: {
            en: {
              title: "مساعد HRB",
              subtitle: "محادثة مع وكلاء المنصة",
              footer: "",
              getStarted: "محادثة جديدة",
              inputPlaceholder: "اكتب رسالتك…",
              closeButtonTooltip: "إغلاق المحادثة",
            },
          },
        });
      })
      .catch(() => {
        if (!disposed)
          setError("تعذّر تحميل المحادثة. أعد تحميل الصفحة للمحاولة.");
      });
    return () => {
      disposed = true;
      chat?.unmount();
    };
  }, [started, configuration]);

  return (
    <section
      dir="rtl"
      className="overflow-hidden rounded-2xl border border-cyan-900/60"
    >
      <div className="space-y-3 p-5">
        <h2 className="font-bold text-white">المساعد التنفيذي</h2>
        {error ? (
          <p role="alert" className="text-sm text-amber-200">
            {error}
          </p>
        ) : !configuration ? (
          <p className="text-sm text-gray-300">جارٍ التحقق من الاتصال…</p>
        ) : !configuration.configured ? (
          <p className="text-sm text-amber-200">
            ربط المساعد لم يكتمل بعد. ستتاح المحادثة بعد تجهيز الاتصال.
          </p>
        ) : !started ? (
          <>
            <p className="text-sm text-gray-300">
              تُرسل رسائلك إلى وكلاء n8n ومزوّد الذكاء الاصطناعي لمعالجتها. اكتب
              المهمة دون بيانات شخصية أو مفاتيح سرية.
            </p>
            <Button onClick={() => setStarted(true)}>
              الموافقة وبدء المحادثة
            </Button>
          </>
        ) : null}
      </div>
      {started && (
        <div
          ref={target}
          className="h-[650px] min-h-[500px] bg-white text-slate-900"
        />
      )}
    </section>
  );
}
