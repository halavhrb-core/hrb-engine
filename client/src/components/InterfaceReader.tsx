import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { Square, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { getLanguage } from "@/lib/i18n";
import { readInterfaceText, speechLanguage } from "./interfaceSpeech";

type Props = { compact?: boolean; className?: string };

export function InterfaceReader({ compact = false, className }: Props) {
  const { key } = useLocation();
  const current = useRef<SpeechSynthesisUtterance | null>(null);
  const [reading, setReading] = useState(false);
  const [english] = useState(() => {
    try {
      return getLanguage() === "en";
    } catch {
      return false;
    }
  });

  const stop = useCallback(() => {
    if (!current.current) return;
    current.current = null;
    setReading(false);
    window.speechSynthesis.cancel();
  }, []);

  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") stop(); };
    const hide = () => { if (document.hidden) stop(); };
    document.addEventListener("keydown", escape);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", stop);
    return () => {
      document.removeEventListener("keydown", escape);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, [key, stop]);

  function toggle() {
    if (current.current) return stop();
    const synth = window.speechSynthesis;
    if (!synth || !window.SpeechSynthesisUtterance) {
      toast.info(english
        ? "This browser cannot read aloud. You can use your device’s screen reader."
        : "هذا المتصفح لا يدعم القراءة الصوتية. يمكنك استخدام قارئ الشاشة في جهازك.");
      return;
    }
    const lines = readInterfaceText();
    if (!lines.length) {
      toast.info(english ? "No visible text to read." : "لا يوجد نص ظاهر مناسب للقراءة.");
      return;
    }
    const localVoices = synth.getVoices().filter(v => v.localService);
    const failed = () => {
      current.current = null;
      setReading(false);
      toast.error(english
        ? "Unable to read aloud. Check the voices installed on your device."
        : "تعذّرت القراءة الصوتية. تحقق من الأصوات المتاحة في إعدادات الجهاز.");
    };
    function speak(index: number) {
      if (index >= lines.length) {
        current.current = null;
        setReading(false);
        return;
      }
      const utterance = new SpeechSynthesisUtterance(lines[index]);
      const lang = speechLanguage(lines[index]);
      const voice = localVoices.find(v => v.lang === lang)
        ?? localVoices.find(v => v.lang.slice(0, 2) === lang.slice(0, 2));
      utterance.lang = voice?.lang ?? lang;
      if (voice) utterance.voice = voice;
      // Ignore delayed callbacks from a stopped session, even after a new start.
      utterance.onend = () => { if (current.current === utterance) speak(index + 1); };
      utterance.onerror = () => { if (current.current === utterance) failed(); };
      current.current = utterance;
      try {
        synth.speak(utterance);
      } catch {
        failed();
      }
    }
    setReading(true);
    speak(0);
  }

  const label = english
    ? (reading ? "Stop reading" : "Read aloud")
    : (reading ? "إيقاف القراءة" : "قراءة الواجهة");
  const Icon = reading ? Square : Volume2;
  return (
    <button
      type="button"
      lang={english ? "en" : "ar"}
      data-reader-skip=""
      aria-label={label}
      title={label}
      onClick={toggle}
      className={cn(
        "inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        !compact && "sm:px-3",
        reading ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-foreground hover:bg-muted",
        className,
      )}
    >
      <Icon className="h-4 w-4" aria-hidden="true" fill={reading ? "currentColor" : "none"} />
      {!compact && <span className="hidden sm:inline">{label}</span>}
    </button>
  );
}

export default InterfaceReader;
