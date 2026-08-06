import { useRef, useState } from "react";
import { CheckCircle2, Loader2, Mic, Square, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
  const [recordingConsent, setRecordingConsent] = useState(false);
  const [externalConsent, setExternalConsent] = useState(false);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef<number>(0);

  const uploadMutation = trpc.voice.getUploadUrl.useMutation();
  const confirmMutation = trpc.voice.confirmUpload.useMutation();
  const transcribeMutation = trpc.voice.transcribe.useMutation();

  const supportedMimeType = () => MIME_CANDIDATES.find(type => MediaRecorder.isTypeSupported(type)) ?? "audio/webm";

  const startRecording = async () => {
    if (!recordingConsent || !externalConsent) {
      toast.error("يلزم اعتماد إقراري التسجيل والمعالجة قبل البدء");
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

      const response = await fetch(upload.uploadUrl, {
        method: "PUT",
        body: blob,
        headers: upload.requiredHeaders,
      });
      if (!response.ok) throw new Error(`UPLOAD_HTTP_${response.status}`);

      await confirmMutation.mutateAsync({
        correlationId: upload.correlationId,
        storageKey: upload.storageKey,
      });

      setState("transcribing");
      const result = await transcribeMutation.mutateAsync({
        correlationId: upload.correlationId,
        allowExternalProcessing: true,
      });
      setTranscript(result.transcript);
      onTranscript?.(result.transcript);
      setState("completed");
      setRecordingConsent(false);
      setExternalConsent(false);
      toast.success("تم حفظ التسجيل وتحويله إلى نص");
    } catch (error) {
      console.error(import.meta.env.DEV ? error : "VOICE_FLOW_FAILED");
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
          disabled={busy || (!recordingConsent || !externalConsent)}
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

      <label className="flex cursor-pointer items-start gap-2 text-xs text-gray-300">
        <Checkbox checked={recordingConsent} onCheckedChange={value => setRecordingConsent(value === true)} />
        <span>أوافق على تسجيل صوتي وحفظه في تخزين HRB المشفر ضمن مؤسستي.</span>
      </label>
      <label className="flex cursor-pointer items-start gap-2 text-xs text-gray-300">
        <Checkbox checked={externalConsent} onCheckedChange={value => setExternalConsent(value === true)} />
        <span>أوافق على إرسال التسجيل إلى مزود تحويل صوت خارجي، وأقر أنه خالٍ من بيانات لا يلزم معالجتها.</span>
      </label>
    </div>
  );
}
