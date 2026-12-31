import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";

type Recognizer = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: (event: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
  onerror: (event: { error: string }) => void;
  onend: () => void;
};
type VoiceWindow = Window & {
  SpeechRecognition?: new () => Recognizer;
  webkitSpeechRecognition?: new () => Recognizer;
};

export default function EliasDictation({
  onInsert,
  remaining,
}: {
  onInsert: (text: string) => void;
  remaining: number;
}) {
  const browser = window as VoiceWindow;
  const Engine = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
  const active = useRef<Recognizer | null>(null);
  const [listening, setListening] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  useEffect(
    () => () => {
      const session = active.current;
      active.current = null;
      session?.abort();
    },
    [],
  );

  function start() {
    if (!Engine || active.current) return;
    setError("");
    setText("");
    try {
      const session = new Engine();
      active.current = session;
      session.lang = "ar-SA";
      session.continuous = false;
      session.interimResults = true;
      session.onresult = (event) => {
        if (active.current === session) {
          setText(
            Array.from(event.results, (row) => row[0].transcript)
              .join(" ")
              .trim(),
          );
        }
      };
      session.onerror = (event) => {
        if (active.current !== session) return;
        active.current = null;
        setListening(false);
        setError(
          event.error === "not-allowed"
            ? "اسمح للمتصفح باستخدام الميكروفون من إعدادات الجهاز."
            : "تعذّر التقاط الصوت. أعد المحاولة أو استخدم إملاء لوحة المفاتيح.",
        );
      };
      session.onend = () => {
        if (active.current !== session) return;
        active.current = null;
        setListening(false);
      };
      session.start();
      setListening(true);
    } catch {
      active.current = null;
      setListening(false);
      setError("تعذّر بدء الإملاء. استخدم ميكروفون لوحة المفاتيح.");
    }
  }

  if (!Engine)
    return <p>لا يدعم هذا المتصفح الإملاء المباشر. اضغط في حقل الرسالة ثم اختر ميكروفون لوحة المفاتيح.</p>;
  return (
    <div className="space-y-3 text-sm leading-6">
      <p>قد يعالج مزوّد المتصفح صوتك. تجنّب المعلومات الخاصة وراجع النص قبل إضافته.</p>
      <button
        type="button"
        className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-slate-800"
        onClick={() => (listening ? active.current?.stop() : start())}
      >
        {listening ? <Square size={18} className="text-rose-300" /> : <Mic size={20} className="text-cyan-300" />}
        {listening ? "أستمع الآن · إيقاف" : text ? "إعادة الإملاء" : "بدء التحدث"}
      </button>
      {error && (
        <p role="alert" className="text-amber-200">
          {error}
        </p>
      )}
      {(listening || text) && (
        <>
          <textarea
            aria-label="مراجعة الإملاء"
            className="w-full rounded-xl bg-slate-950 p-3 text-base"
            rows={4}
            readOnly={listening}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          {text.length > remaining && <p role="alert">اختصر الإملاء ليتسع في المسودة.</p>}
          <button
            type="button"
            className="min-h-11 w-full rounded-xl bg-cyan-300 font-bold text-slate-950 disabled:opacity-50"
            disabled={listening || !text.trim() || text.length > remaining}
            onClick={() => onInsert(text.trim())}
          >
            إضافة إلى المسودة
          </button>
        </>
      )}
    </div>
  );
}
