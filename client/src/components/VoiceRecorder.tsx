import { useState, useRef, useCallback } from "react";
import { trpc } from "@/lib/trpc";
import { Mic, MicOff, Upload, Loader2, CheckCircle, AlertCircle } from "lucide-react";
import { toast } from "sonner";

type RecordingState = "idle" | "recording" | "uploading" | "transcribing" | "done" | "error";

interface VoiceRecorderProps {
  onTranscription?: (text: string, language: string) => void;
  placeholder?: string;
  className?: string;
}

export default function VoiceRecorder({ onTranscription, placeholder = "اضغط للتسجيل الصوتي", className }: VoiceRecorderProps) {
  const [state, setState] = useState<RecordingState>("idle");
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState("");
  const [duration, setDuration] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const getUploadUrl = trpc.voice.getUploadUrl.useMutation();
  const transcribe = trpc.voice.transcribe.useMutation();
  const serviceStatus = trpc.voice.serviceStatus.useQuery();

  const startRecording = useCallback(async () => {
    try {
      setError("");
      setTranscript("");
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "audio/mp4";
      const mr = new MediaRecorder(stream, { mimeType });
      chunksRef.current = [];
      mr.ondataavailable = e => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      mr.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (blob.size === 0) { setState("error"); setError("لم يتم تسجيل أي صوت"); return; }
        if (blob.size > 50 * 1024 * 1024) { setState("error"); setError("الملف أكبر من 50MB"); return; }
        await uploadAndTranscribe(blob, mimeType);
      };
      mr.start(1000);
      mediaRecorderRef.current = mr;
      setState("recording");
      setDuration(0);
      timerRef.current = setInterval(() => setDuration(d => d + 1), 1000);
    } catch (err: any) {
      setState("error");
      setError(err?.message?.includes("Permission") ? "يرجى السماح بالوصول للميكروفون" : "خطأ في بدء التسجيل");
    }
  }, []);

  const stopRecording = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    mediaRecorderRef.current?.stop();
    setState("uploading");
  }, []);

  const uploadAndTranscribe = async (blob: Blob, mimeType: string) => {
    try {
      setState("uploading");
      const ext = mimeType.includes("mp4") ? "mp4" : "webm";
      const { uploadUrl, storageKey } = await getUploadUrl.mutateAsync({
        filename: `recording.${ext}`,
        contentType: mimeType.split(";")[0] as any,
        sizeBytes: blob.size,
      });
      // رفع مباشر إلى S3
      const uploadResp = await fetch(uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": mimeType.split(";")[0] },
        body: blob,
      });
      if (!uploadResp.ok) throw new Error("فشل رفع الملف");
      setState("transcribing");
      const result = await transcribe.mutateAsync({ storageKey, language: "ar" });
      setTranscript(result.text);
      setState("done");
      onTranscription?.(result.text, result.language);
      toast.success(`تم التحويل (${result.language}) — ${Math.round(result.duration)}ث`);
    } catch (err: any) {
      setState("error");
      setError(err?.message ?? "فشل التحويل");
      toast.error("فشل التسجيل الصوتي");
    }
  };

  const reset = () => { setState("idle"); setTranscript(""); setError(""); setDuration(0); };

  const isAvailable = serviceStatus.data?.available !== false;
  const isRecording = state === "recording";
  const isBusy = ["uploading", "transcribing"].includes(state);

  const formatDuration = (s: number) => `${Math.floor(s / 60).toString().padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`;

  return (
    <div className={`flex flex-col gap-2 ${className ?? ""}`} dir="rtl">
      {/* زر التسجيل */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={isRecording ? stopRecording : startRecording}
          disabled={isBusy || !isAvailable}
          aria-label={isRecording ? "إيقاف التسجيل" : placeholder}
          className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold text-white transition-all active:scale-95 disabled:opacity-50"
          style={{
            background: isRecording
              ? "linear-gradient(135deg, oklch(0.58 0.22 25), oklch(0.50 0.22 25))"
              : "linear-gradient(135deg, oklch(0.42 0.22 264), oklch(0.50 0.22 264))",
          }}
        >
          {isBusy ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : isRecording ? (
            <MicOff className="w-4 h-4" />
          ) : (
            <Mic className="w-4 h-4" />
          )}
          {isBusy
            ? state === "uploading" ? "جاري الرفع..." : "جاري التحويل..."
            : isRecording
            ? `إيقاف (${formatDuration(duration)})`
            : placeholder}
        </button>
        {state === "done" && (
          <button type="button" onClick={reset} className="text-xs px-3 py-1.5 rounded-lg border"
            style={{ borderColor: "oklch(0.22 0.04 255)", color: "oklch(0.60 0.01 240)" }}>
            تسجيل جديد
          </button>
        )}
      </div>

      {/* شريط التسجيل */}
      {isRecording && (
        <div className="flex items-center gap-2 text-xs" style={{ color: "oklch(0.58 0.22 25)" }}>
          <span className="w-2 h-2 rounded-full animate-pulse" style={{ background: "oklch(0.58 0.22 25)" }} />
          يتم التسجيل — {formatDuration(duration)}
        </div>
      )}

      {/* النتيجة */}
      {state === "done" && transcript && (
        <div className="rounded-xl border p-3" style={{ background: "oklch(0.55 0.18 145 / 0.06)", borderColor: "oklch(0.55 0.18 145 / 0.25)" }}>
          <div className="flex items-center gap-1.5 mb-1.5">
            <CheckCircle className="w-3.5 h-3.5" style={{ color: "oklch(0.55 0.18 145)" }} />
            <span className="text-xs font-medium" style={{ color: "oklch(0.55 0.18 145)" }}>النص المحوَّل</span>
          </div>
          <p className="text-sm text-white leading-relaxed">{transcript}</p>
          <button type="button" className="mt-2 text-xs px-2 py-1 rounded-lg"
            style={{ background: "oklch(0.42 0.22 264 / 0.15)", color: "oklch(0.55 0.20 264)" }}
            onClick={() => { navigator.clipboard.writeText(transcript); toast.success("تم النسخ"); }}>
            نسخ النص
          </button>
        </div>
      )}

      {/* الخطأ */}
      {state === "error" && error && (
        <div className="flex items-center gap-2 text-xs rounded-xl px-3 py-2"
          style={{ background: "oklch(0.58 0.22 25 / 0.08)", color: "oklch(0.58 0.22 25)", border: "1px solid oklch(0.58 0.22 25 / 0.25)" }}>
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          {error}
        </div>
      )}

      {/* حالة الخدمة */}
      {!isAvailable && (
        <p className="text-xs" style={{ color: "oklch(0.55 0.01 240)" }}>
          خدمة التسجيل الصوتي غير متاحة في هذه البيئة
        </p>
      )}
    </div>
  );
}

