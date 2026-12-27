import { useEffect, useRef, useState } from "react";
import "@n8n/chat/style.css";
import { Button } from "@/components/ui/button";

// The authenticated status endpoint is responsible for the exact allowed origin and agent.
function privateAgentLink(value: unknown): string | undefined {
  if (typeof value !== "string") return;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return;
    if (!/^\/projects\/[\w-]+\/agents\/[\w-]+\/?$/.test(url.pathname)) return;
    return url.href;
  } catch {
    return;
  }
}

export default function OwnerN8nChat() {
  const target = useRef<HTMLDivElement>(null);
  const [configuration, setConfiguration] = useState<{
    configured: boolean;
    streaming: boolean;
    eliasUrl?: string;
  } | null>(null);
  const [error, setError] = useState("");
  const [started, setStarted] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/owner/chat/status", {
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
    })
      .then(async response => {
        if (!response.ok) throw new Error("STATUS_UNAVAILABLE");
        const data = await response.json();
        setConfiguration({
          configured: data.configured === true,
          streaming: data.streaming === true,
          eliasUrl: privateAgentLink(data.eliasUrl),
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
        {configuration?.eliasUrl && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-cyan-900/60 pb-4">
            <div>
              <h2 className="font-bold text-white">التواصل مع إلياس</h2>
              <p className="mt-1 text-sm text-gray-300">تفتح صفحة الوكيل في نافذة جديدة بحسابك المخوّل.</p>
            </div>
            <Button asChild>
              <a href={configuration.eliasUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">
                فتح إلياس في n8n
              </a>
            </Button>
          </div>
        )}
        <h2 className="font-bold text-white">المساعد التنفيذي · محادثة مع فريق المنصة</h2>
        <p className="text-sm text-gray-300">هذه القناة مستقلة عن صفحة إلياس. ناقش قراراتك معه في صفحته الخاصة.</p>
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
