/**
 * VoiceRecorder — تسجيل صوتي حقيقي
 * MediaRecorder → S3 presign → PostgreSQL metadata → Whisper transcription
 */
import { useState, useRef } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Mic, Square, Loader2, CheckCircle2, XCircle } from "lucide-react";
import { toast } from "sonner";

type RecordingState = "idle" | "recording" | "uploading" | "transcribing" | "completed" | "failed";

const STATE_LABELS: Record<RecordingState, string> = {
  idle: "جاهز للتسجيل",
  recording: "جاري التسجيل...",
  uploading: "جاري الرفع...",
  transcribing: "جاري التحويل...",
  completed: "تم بنجاح",
  failed: "فشل — حاول مجدداً",
};

export default function VoiceRecorder({ sessionId, onTranscript }: { sessionId: string; onTranscript?: (text: string) => void }) {
  const [state, setState] = useState<RecordingState>("idle");
  const [transcript, setTranscript] = useState("");
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const uploadMut = trpc.voice.getUploadUrl.useMutation();
  const confirmMut = trpc.voice.confirmUpload.useMutation();
  const transcribeMut = trpc.voice.transcribe.useMutation();

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream, { mimeType: "audio/webm" });
      chunksRef.current = [];
      recorder.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      recorder.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        await handleUpload(blob);
      };
      recorder.start();
      mediaRef.current = recorder;
      setState("recording");
    } catch {
      toast.error("لم يتم السماح بالوصول إلى الميكروفون");
      setState("failed");
    }
  };

  const stopRecording = () => {
    if (mediaRef.current?.state === "recording") {
      mediaRef.current.stop();
      setState("uploading");
    }
  };

  const handleUpload = async (blob: Blob) => {
    try {
      const data = await uploadMut.mutateAsync({
        sessionId,
        fileSizeBytes: blob.size,
        mimeType: "audio/webm",
      });

      // Upload to S3 via presigned URL
      await fetch(data.uploadUrl, { method: "PUT", body: blob, headers: { "Content-Type": "audio/webm" } });
      await confirmMut.mutateAsync({ correlationId: data.correlationId, storageKey: data.storageKey });

      setState("transcribing");
      const result = await transcribeMut.mutateAsync({ correlationId: data.correlationId });

      if (result.status === "failed") {
        setState("failed");
        toast.error(result.message);
      } else {
        setState("completed");
        if (result.message) {
          setTranscript(result.message);
          onTranscript?.(result.message);
        }
        toast.success("تم تحويل الصوت بنجاح");
      }
    } catch (err) {
      setState("failed");
      toast.error("فشل رفع التسجيل");
    }
  };

  const StateIcon = state === "completed" ? CheckCircle2 : state === "failed" ? XCircle : state === "idle" ? Mic : Loader2;

  return (
    <div className="flex items-center gap-3 p-3 bg-[oklch(0.1_0.02_255)] rounded-lg border border-[oklch(0.2_0.03_255)]">
      <Button
        size="sm"
        variant={state === "recording" ? "destructive" : "outline"}
        onClick={state === "recording" ? stopRecording : startRecording}
        disabled={state === "uploading" || state === "transcribing"}
        className="shrink-0"
      >
        {state === "recording" ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
      </Button>
      <div className="flex-1 min-w-0">
        <p className="text-xs text-gray-400">{STATE_LABELS[state]}</p>
        {transcript && <p className="text-sm text-white truncate mt-1">{transcript}</p>}
      </div>
      <StateIcon className={`w-5 h-5 shrink-0 ${
        state === "completed" ? "text-green-500" : state === "failed" ? "text-red-500" :
        state === "recording" ? "text-red-500 animate-pulse" : state === "idle" ? "text-gray-400" : "text-blue-500 animate-spin"
      }`} />
    </div>
  );
}
