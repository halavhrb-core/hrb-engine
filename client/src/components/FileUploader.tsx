import { useState, useRef, useCallback } from "react";
import { trpc } from "@/lib/trpc";
import { Upload, X, CheckCircle, AlertCircle, FileText, Image, File } from "lucide-react";
import { toast } from "sonner";

const ALLOWED_TYPES: Record<string, string[]> = {
  "application/pdf": [".pdf"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/webp": [".webp"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
  "text/csv": [".csv"],
};
const MAX_SIZE_MB = 20;

type UploadState = "idle" | "uploading" | "done" | "error";

interface UploadedFile {
  name: string;
  size: number;
  type: string;
  storageKey: string;
  storageUrl: string;
}

interface FileUploaderProps {
  onUpload?: (file: UploadedFile) => void;
  accept?: string[];
  maxSizeMB?: number;
  label?: string;
  storagePrefix?: string;
}

function getFileIcon(type: string) {
  if (type.startsWith("image/")) return <Image className="w-4 h-4" />;
  if (type === "application/pdf" || type.includes("word") || type.includes("sheet")) return <FileText className="w-4 h-4" />;
  return <File className="w-4 h-4" />;
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Hook داخلي لاستخدام tRPC presign
function usePresignMutation() {
  return trpc.storagePresign.put.useMutation();
}

export default function FileUploader({
  onUpload,
  accept,
  maxSizeMB = MAX_SIZE_MB,
  label = "اسحب الملف هنا أو اضغط للاختيار",
  storagePrefix = "uploads",
}: FileUploaderProps) {
  const [state, setState] = useState<UploadState>("idle");
  const [progress, setProgress] = useState(0);
  const [uploaded, setUploaded] = useState<UploadedFile | null>(null);
  const [error, setError] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const presignMut = usePresignMutation();

  const allowedTypes = accept ?? Object.keys(ALLOWED_TYPES);
  const acceptAttr = allowedTypes.flatMap(t => ALLOWED_TYPES[t] ?? [t]).join(",");

  const validate = (file: File): string | null => {
    if (!allowedTypes.includes(file.type)) return `نوع الملف غير مدعوم (${file.type})`;
    if (file.size > maxSizeMB * 1024 * 1024) return `الملف أكبر من ${maxSizeMB}MB`;
    return null;
  };

  const uploadFile = useCallback(async (file: File) => {
    const validationError = validate(file);
    if (validationError) { setError(validationError); setState("error"); return; }

    setState("uploading");
    setProgress(0);
    setError("");

    try {
      // الخطوة 1: الحصول على presigned URL عبر tRPC
      const ext = file.name.split(".").pop() ?? "bin";
      const key = `${storagePrefix}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const { uploadUrl, storageKey: finalKey } = await presignMut.mutateAsync({
        key,
        contentType: file.type,
      });

      // الخطوة 2: رفع مباشر إلى S3 مع تتبع التقدم
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.upload.onprogress = e => {
          if (e.lengthComputable) setProgress(Math.round((e.loaded / e.total) * 100));
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) resolve();
          else reject(new Error(`فشل الرفع (${xhr.status})`));
        };
        xhr.onerror = () => reject(new Error("خطأ في الشبكة"));
        xhr.open("PUT", uploadUrl);
        xhr.setRequestHeader("Content-Type", file.type);
        xhr.send(file);
      });

      const result: UploadedFile = {
        name: file.name,
        size: file.size,
        type: file.type,
        storageKey: finalKey,
        storageUrl: `/manus-storage/${finalKey}`,
      };
      setUploaded(result);
      setState("done");
      setProgress(100);
      onUpload?.(result);
      toast.success(`تم رفع ${file.name}`);
    } catch (err: any) {
      setState("error");
      setError(err?.message ?? "فشل رفع الملف");
      toast.error("فشل رفع الملف");
    }
  }, [storagePrefix, maxSizeMB, onUpload]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) uploadFile(file);
  }, [uploadFile]);

  const reset = () => { setState("idle"); setUploaded(null); setError(""); setProgress(0); };

  return (
    <div className="flex flex-col gap-2" dir="rtl">
      {state === "idle" || state === "error" ? (
        <div
          className="rounded-2xl border-2 border-dashed p-6 flex flex-col items-center gap-3 cursor-pointer transition-colors"
          style={{
            borderColor: isDragging ? "oklch(0.42 0.22 264)" : "oklch(0.22 0.04 255)",
            background: isDragging ? "oklch(0.42 0.22 264 / 0.06)" : "oklch(0.13 0.03 255)",
          }}
          onDragOver={e => { e.preventDefault(); setIsDragging(true); }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          role="button"
          aria-label={label}
          tabIndex={0}
          onKeyDown={e => e.key === "Enter" && inputRef.current?.click()}
        >
          <Upload className="w-8 h-8" style={{ color: "oklch(0.42 0.22 264)" }} />
          <p className="text-sm text-center" style={{ color: "oklch(0.75 0.01 240)" }}>{label}</p>
          <p className="text-xs" style={{ color: "oklch(0.55 0.01 240)" }}>
            {Object.values(ALLOWED_TYPES).flat().join(" · ")} — حد {maxSizeMB}MB
          </p>
          <input ref={inputRef} type="file" className="hidden" accept={acceptAttr}
            onChange={e => { const f = e.target.files?.[0]; if (f) uploadFile(f); }} />
        </div>
      ) : state === "uploading" ? (
        <div className="rounded-2xl border p-4 space-y-3" style={{ background: "oklch(0.13 0.03 255)", borderColor: "oklch(0.22 0.04 255)" }}>
          <div className="flex items-center gap-2">
            <Upload className="w-4 h-4 animate-bounce" style={{ color: "oklch(0.42 0.22 264)" }} />
            <span className="text-sm text-white">جاري الرفع... {progress}%</span>
          </div>
          <div className="w-full rounded-full h-2" style={{ background: "oklch(0.18 0.03 255)" }}>
            <div className="h-2 rounded-full transition-all duration-300"
              style={{ width: `${progress}%`, background: "linear-gradient(90deg, oklch(0.42 0.22 264), oklch(0.65 0.15 75))" }} />
          </div>
        </div>
      ) : state === "done" && uploaded ? (
        <div className="rounded-2xl border p-4 flex items-center gap-3" style={{ background: "oklch(0.55 0.18 145 / 0.06)", borderColor: "oklch(0.55 0.18 145 / 0.3)" }}>
          <div className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: "oklch(0.55 0.18 145 / 0.15)" }}>
            {getFileIcon(uploaded.type)}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-white truncate">{uploaded.name}</p>
            <p className="text-xs" style={{ color: "oklch(0.55 0.01 240)" }}>{formatSize(uploaded.size)}</p>
          </div>
          <CheckCircle className="w-5 h-5 shrink-0" style={{ color: "oklch(0.55 0.18 145)" }} />
          <button type="button" onClick={reset} aria-label="إزالة الملف"
            className="p-1 rounded-lg transition-colors" style={{ color: "oklch(0.55 0.01 240)" }}>
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : null}

      {state === "error" && error && (
        <div className="flex items-center gap-2 text-xs rounded-xl px-3 py-2"
          style={{ background: "oklch(0.58 0.22 25 / 0.08)", color: "oklch(0.58 0.22 25)", border: "1px solid oklch(0.58 0.22 25 / 0.25)" }}>
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          {error}
        </div>
      )}
    </div>
  );
}
