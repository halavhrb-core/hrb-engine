import { useRef, useState } from "react";
import { CheckCircle2, Loader2, Mic, ShieldCheck, Square, XCircle } from "lucide-react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";

type RecordingState = "idle" | "recording" | "uploading" | "transcribing" | "completed" | "failed";

const STATE_LABELS: Record<RecordingState, string> = {
  idle: "جاهز للتسجيل",
  recording: "جاري التسجيل...",
  uploading: "جاري الرفع الآمن...",
  transcribing: "جاري التحويل إلى نص...",
  completed: "اكتمل التسجيل والتحويل",
  failed: "تعذرت العملية",
};

const MIME_CANDIDATES = ["audio/webm", "audio/mp4", "audio/ogg"] as const;

export default function VoiceRecorder({ sessionId, onTranscript }: { sessionId: string; onTranscript?: (text: string) => void }) {
  const [state, setState] = useState<RecordingState>("idle");
  const [transcript, setTranscript] = useState("");
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef<number>(0);

  const consent = trpc.system.consentStatus.useQuery(undefined, { retry: false });
  const uploadMutation = trpc.voice.getUploadUrl.useMutation();
  const confirmMutation = trpc.voice.confirmUpload.useMutation();
  const transcribeMutation = trpc.voice.transcribe.useMutation();

  const recordingApproved = consent.data?.purposes.voice_recording === true;
  const externalApproved = consent.data?.purposes.voice_external_processing === true;
  const voiceReady = recordingApproved && externalApproved;
  const supportedMimeType = () => MIME_CANDIDATES.find(type => MediaRecorder.isTypeSupported(type)) ?? "audio/webm";

  const startRecording = async () => {
    if (!voiceReady) {
      toast.error("اعتمد موافقات الصوت من مركز الخصوصية أولاً");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = supportedMimeType();
      const recorder = new MediaRecorder(stream, { mimeType });
      chunksRef.current = [];
      startedAtRef.current = Date.now();
      recorder.ondataavailable = event => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach(track => track.stop());
        const blob = new Blob(chunksRef.current, { type: mimeType });
        await uploadAndTranscribe(blob, mimeType, Date.now() - startedAtRef.current);
      };
      recorder.start(1000);
      mediaRef.current = recorder;
      setState("recording");
    } catch {
      toast.error("تعذر الوصول إلى الميكروفون");
      setState("failed");
    }
  };

  const stopRecording = () => {
    if (mediaRef.current?.state === "recording") {
      mediaRef.current.stop();
      setState("uploading");
    }
  };

  const uploadAndTranscribe = async (blob: Blob, mimeType: string, durationMs: number) => {
    try {
      if (blob.size <= 0) throw new Error("EMPTY_RECORDING");
      const upload = await uploadMutation.mutateAsync({
        sessionId,
        fileSizeBytes: blob.size,
        mimeType: mimeType as "audio/webm" | "audio/mp4" | "audio/mpeg" | "audio/wav" | "audio/ogg",
        durationMs,
        recordingConsent: true,
      });

      const response = await fetch(upload.uploadUrl, { method: "PUT", body: blob, headers: upload.requiredHeaders });
      if (!response.ok) throw new Error(`UPLOAD_HTTP_${response.status}`);
      await confirmMutation.mutateAsync({ correlationId: upload.correlationId, storageKey: upload.storageKey });

      setState("transcribing");
      const result = await transcribeMutation.mutateAsync({ correlationId: upload.correlationId, allowExternalProcessing: true });
      setTranscript(result.transcript);
      onTranscript?.(result.transcript);
      setState("completed");
      toast.success("تم حفظ التسجيل وتحويله إلى نص");
    } catch (error) {
      if (import.meta.env.DEV) console.error(error);
      setState("failed");
      toast.error("تعذر حفظ التسجيل أو تحويله");
    }
  };

  const StateIcon = state === "completed" ? CheckCircle2 : state === "failed" ? XCircle : state === "idle" ? Mic : Loader2;
  const busy = state === "uploading" || state === "transcribing";

  return (
    <div className="space-y-3 rounded-lg border border-[oklch(0.2_0.03_255)] bg-[oklch(0.1_0.02_255)] p-3" dir="rtl">
      <div className="flex items-center gap-3">
        <Button
          size="sm"
          variant={state === "recording" ? "destructive" : "outline"}
          onClick={state === "recording" ? stopRecording : startRecording}
          disabled={busy || !voiceReady}
          className="shrink-0"
        >
          {state === "recording" ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </Button>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-gray-400">{STATE_LABELS[state]}</p>
          {transcript && <p className="mt-1 truncate text-sm text-white">{transcript}</p>}
        </div>
        <StateIcon className={`h-5 w-5 shrink-0 ${state === "completed" ? "text-green-500" : state === "failed" ? "text-red-500" : state === "recording" ? "animate-pulse text-red-500" : state === "idle" ? "text-gray-400" : "animate-spin text-blue-500"}`} />
      </div>

      {!voiceReady && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-200">
          <span>موافقات التسجيل والمعالجة الخارجية غير مكتملة.</span>
          <Link href="/privacy"><Button size="sm" variant="outline"><ShieldCheck className="ml-1 h-4 w-4" />مركز الخصوصية</Button></Link>
        </div>
      )}
    </div>
  );
}
