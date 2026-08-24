import { useCallback, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle,
  File,
  FileText,
  Image,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { trpc } from "@/lib/trpc";

const ALLOWED_TYPES: Record<string, string[]> = {
  "application/pdf": [".pdf"],
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/webp": [".webp"],
};
const MAX_SIZE_MB = 16;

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
  if (type.startsWith("image/")) return <Image className="h-4 w-4" />;
  if (type === "application/pdf") return <FileText className="h-4 w-4" />;
  return <File className="h-4 w-4" />;
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function FileUploader({
  onUpload,
  accept,
  maxSizeMB = MAX_SIZE_MB,
  label = "اسحب الملف هنا أو اضغط للاختيار",
  storagePrefix = "uploads",
}: FileUploaderProps) {
  const effectiveMaxSizeMB = Math.min(maxSizeMB, MAX_SIZE_MB);
  const [state, setState] = useState<UploadState>("idle");
  const [progress, setProgress] = useState(0);
  const [uploaded, setUploaded] = useState<UploadedFile | null>(null);
  const [error, setError] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const presignMutation = trpc.storagePresign.put.useMutation();
  const removeMutation = trpc.storagePresign.remove.useMutation();

  const allowedTypes = (accept ?? Object.keys(ALLOWED_TYPES)).filter(
    (type) => type in ALLOWED_TYPES,
  );
  const acceptAttr = allowedTypes
    .flatMap((type) => ALLOWED_TYPES[type] ?? [])
    .join(",");

  const validate = useCallback(
    (file: File): string | null => {
      if (!privacyAccepted)
        return "يجب تأكيد خلو الملف من البيانات الشخصية غير المصرح بها";
      if (!allowedTypes.includes(file.type))
        return `نوع الملف غير مدعوم (${file.type || "غير معروف"})`;
      if (file.size <= 0) return "الملف فارغ";
      if (file.size > effectiveMaxSizeMB * 1024 * 1024)
        return `الملف أكبر من ${effectiveMaxSizeMB}MB`;
      return null;
    },
    [allowedTypes, effectiveMaxSizeMB, privacyAccepted],
  );

  const uploadFile = useCallback(
    async (file: File) => {
      const validationError = validate(file);
      if (validationError) {
        setError(validationError);
        setState("error");
        return;
      }

      setState("uploading");
      setProgress(0);
      setError("");

      try {
        const ext = file.name.split(".").pop()?.toLowerCase() ?? "bin";
        const key = `${storagePrefix}/${Date.now()}_${crypto.randomUUID().slice(0, 8)}.${ext}`;
        const presign = await presignMutation.mutateAsync({
          key,
          contentType: file.type,
          contentLength: file.size,
        });

        await new Promise<void>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.upload.onprogress = (event) => {
            if (event.lengthComputable)
              setProgress(Math.round((event.loaded / event.total) * 100));
          };
          xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) resolve();
            else reject(new Error(`فشل الرفع (${xhr.status})`));
          };
          xhr.onerror = () => reject(new Error("خطأ في الشبكة"));
          xhr.open("PUT", presign.uploadUrl);
          for (const [header, value] of Object.entries(
            presign.requiredHeaders ?? {},
          )) {
            xhr.setRequestHeader(header, String(value));
          }
          xhr.send(file);
        });

        const result: UploadedFile = {
          name: file.name,
          size: file.size,
          type: file.type,
          storageKey: presign.storageKey,
          storageUrl: "",
        };
        setUploaded(result);
        setState("done");
        setProgress(100);
        onUpload?.(result);
        toast.success(`تم رفع ${file.name} إلى تخزين HRB المعزول`);
      } catch (caught) {
        setState("error");
        const message =
          caught instanceof Error ? caught.message : "فشل رفع الملف";
        setError(message);
        toast.error("فشل رفع الملف");
      }
    },
    [onUpload, presignMutation, storagePrefix, validate],
  );

  const handleDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      setIsDragging(false);
      const file = event.dataTransfer.files[0];
      if (file) void uploadFile(file);
    },
    [uploadFile],
  );

  const reset = () => {
    setState("idle");
    setUploaded(null);
    setError("");
    setProgress(0);
  };

  const removeUploadedFile = async () => {
    if (!uploaded) return;
    try {
      await removeMutation.mutateAsync({ key: uploaded.storageKey });
      reset();
      toast.success("تم حذف الملف من تخزين HRB");
    } catch {
      toast.error("تعذر حذف الملف من التخزين");
    }
  };

  return (
    <div className="flex flex-col gap-3" dir="rtl">
      <label className="flex items-start gap-2 rounded-xl border border-amber-900/40 bg-amber-950/20 p-3 text-xs text-amber-100">
        <Checkbox
          checked={privacyAccepted}
          onCheckedChange={(value) => setPrivacyAccepted(value === true)}
        />
        <span>
          أقر أن الملف خالٍ من بيانات شخصية غير مصرح بها، وأن رفعه مطلوب للغرض
          التشغيلي المحدد.
        </span>
      </label>

      {state === "idle" || state === "error" ? (
        <div
          className="flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed p-6 transition-colors"
          style={{
            borderColor: isDragging
              ? "oklch(0.42 0.22 264)"
              : "oklch(0.22 0.04 255)",
            background: isDragging
              ? "oklch(0.42 0.22 264 / 0.06)"
              : "oklch(0.13 0.03 255)",
            opacity: privacyAccepted ? 1 : 0.6,
          }}
          onDragOver={(event) => {
            event.preventDefault();
            if (privacyAccepted) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => privacyAccepted && inputRef.current?.click()}
          role="button"
          aria-disabled={!privacyAccepted}
          aria-label={label}
          tabIndex={privacyAccepted ? 0 : -1}
          onKeyDown={(event) =>
            event.key === "Enter" &&
            privacyAccepted &&
            inputRef.current?.click()
          }
        >
          <Upload
            className="h-8 w-8"
            style={{ color: "oklch(0.42 0.22 264)" }}
          />
          <p
            className="text-center text-sm"
            style={{ color: "oklch(0.75 0.01 240)" }}
          >
            {label}
          </p>
          <p className="text-xs" style={{ color: "oklch(0.55 0.01 240)" }}>
            PDF وصور فقط — حد {effectiveMaxSizeMB}MB
          </p>
          <input
            ref={inputRef}
            type="file"
            className="hidden"
            accept={acceptAttr}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void uploadFile(file);
            }}
          />
        </div>
      ) : state === "uploading" ? (
        <div
          className="space-y-3 rounded-2xl border p-4"
          style={{
            background: "oklch(0.13 0.03 255)",
            borderColor: "oklch(0.22 0.04 255)",
          }}
        >
          <div className="flex items-center gap-2">
            <Upload
              className="h-4 w-4 animate-bounce"
              style={{ color: "oklch(0.42 0.22 264)" }}
            />
            <span className="text-sm text-white">
              جاري الرفع الآمن... {progress}%
            </span>
          </div>
          <div
            className="h-2 w-full rounded-full"
            style={{ background: "oklch(0.18 0.03 255)" }}
          >
            <div
              className="h-2 rounded-full transition-all duration-300"
              style={{
                width: `${progress}%`,
                background: "oklch(0.55 0.18 145)",
              }}
            />
          </div>
        </div>
      ) : state === "done" && uploaded ? (
        <div
          className="flex items-center gap-3 rounded-2xl border p-4"
          style={{
            background: "oklch(0.55 0.18 145 / 0.06)",
            borderColor: "oklch(0.55 0.18 145 / 0.3)",
          }}
        >
          <div
            className="flex h-9 w-9 items-center justify-center rounded-xl"
            style={{ background: "oklch(0.55 0.18 145 / 0.15)" }}
          >
            {getFileIcon(uploaded.type)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-white">
              {uploaded.name}
            </p>
            <p className="text-xs" style={{ color: "oklch(0.55 0.01 240)" }}>
              {formatSize(uploaded.size)}
            </p>
          </div>
          <CheckCircle
            className="h-5 w-5 shrink-0"
            style={{ color: "oklch(0.55 0.18 145)" }}
          />
          <button
            type="button"
            onClick={() => void removeUploadedFile()}
            disabled={removeMutation.isPending}
            aria-label="حذف الملف من التخزين"
            className="rounded-lg p-1 disabled:opacity-50"
            style={{ color: "oklch(0.55 0.01 240)" }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {state === "error" && error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-900/40 bg-red-950/20 px-3 py-2 text-xs text-red-300">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          {error}
        </div>
      )}
    </div>
  );
}
