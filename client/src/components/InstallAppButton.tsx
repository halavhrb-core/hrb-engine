import { useEffect, useMemo, useState } from "react";
import { Download, Share2, Smartphone } from "lucide-react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export default function InstallAppButton() {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  const standalone = useMemo(() => {
    if (typeof window === "undefined") return false;
    return window.matchMedia?.("(display-mode: standalone)")?.matches
      || Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
  }, []);

  const isIos = useMemo(() => {
    if (typeof navigator === "undefined") return false;
    return /iphone|ipad|ipod/i.test(navigator.userAgent);
  }, []);

  useEffect(() => {
    const beforeInstall = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPrompt(null);
      setShowHelp(false);
    };

    window.addEventListener("beforeinstallprompt", beforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", beforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (standalone || installed) {
    return (
      <div className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 text-sm font-bold text-emerald-100">
        <Smartphone className="h-4 w-4" />
        HRB مثبت كتطبيق
      </div>
    );
  }

  const install = async () => {
    if (prompt) {
      await prompt.prompt();
      await prompt.userChoice;
      setPrompt(null);
      return;
    }
    setShowHelp(true);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/20 px-4 text-sm font-bold text-white hover:bg-white/10"
      >
        <Download className="h-4 w-4" />
        تثبيت HRB
      </button>

      {showHelp ? (
        <div className="absolute left-0 top-14 z-30 w-80 rounded-2xl border border-slate-200 bg-white p-4 text-right text-slate-900 shadow-xl" dir="rtl">
          <div className="flex items-start gap-2">
            <Share2 className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" />
            <div>
              <p className="font-black">{isIos ? "التثبيت على iPhone" : "تثبيت التطبيق"}</p>
              <p className="mt-1 text-sm leading-6 text-slate-600">
                {isIos
                  ? "افتح HRB في Safari، اضغط مشاركة، ثم «إضافة إلى الشاشة الرئيسية». بعدها يفتح HRB كتطبيق مستقل."
                  : "من قائمة المتصفح اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية». في Chrome سيظهر زر التثبيت تلقائياً عند استيفاء شروط المتصفح."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowHelp(false)}
            className="mt-3 text-xs font-bold text-blue-700"
          >
            إغلاق
          </button>
        </div>
      ) : null}
    </div>
  );
}