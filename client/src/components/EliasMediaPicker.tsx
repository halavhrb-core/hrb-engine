import { useEffect, useId, useRef, useState } from "react";
import { Camera, FileText, Images, Plus, Video, X } from "lucide-react";
import { captureNativePhotoFile, hasNativeCamera } from "@/lib/nativeRuntime";
import EliasAttachment from "./EliasAttachment";
import AdvisorMediaUpload from "./AdvisorMediaUpload";
import { reviewInfo } from "./eliasMedia.ts";

// Tenant entry point: no owner tools, owner provider grants or owner endpoints.
export default function EliasMediaPicker({ remaining, disabled, onInsert, admitted, storageReady }: {
  admitted: boolean;
  storageReady: boolean;
  remaining: number;
  disabled?: boolean;
  onInsert: (text: string) => void;
}) {
  const canUpload = admitted && storageReady && !disabled;
  const modal = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (disabled) modal.current?.close();
  }, [disabled]);
  async function takePhoto() {
    try {
      const photo = await captureNativePhotoFile("elias");
      if (photo && modal.current?.open) setFile(photo);
    } catch {
      setError("تعذّر فتح الكاميرا. اختر صورة محفوظة.");
    }
  }
  function insert(text: string) {
    if (admitted && !disabled && text.length <= remaining) { modal.current?.close(); onInsert(text); }
  }
  return (
    <>
      <button type="button" aria-label="إضافة" aria-haspopup="dialog" disabled={disabled}
        className="inline-grid size-12 shrink-0 place-items-center rounded-xl border border-slate-300 bg-white text-blue-800 disabled:opacity-50"
        onClick={() => modal.current?.showModal()}>
        <Plus aria-hidden size={23} />
      </button>
      <dialog ref={modal} dir="rtl" aria-labelledby={title}
        onClose={() => { setError(""); setFile(null); }}
        className="fixed m-auto max-h-[90dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl bg-slate-900 px-4 pb-4 text-slate-100 backdrop:bg-black/70 [overflow-wrap:anywhere]">
        <header className="sticky top-0 z-10 flex items-center justify-between gap-2 bg-slate-900 py-2">
          <h3 id={title} className="font-semibold">{file ? "مراجعة المرفق" : "إضافة"}</h3>
          <button type="button" aria-label="إغلاق" className="grid size-11 place-items-center" onClick={() => modal.current?.close()}>
            <X size={20} />
          </button>
        </header>
        {file ? (
          <div className="space-y-3">
            <EliasAttachment localOnly={!admitted} file={file} remaining={remaining} onDiscard={() => modal.current?.close()} onInsert={insert}
              renderUpload={(copy, key) => canUpload && <AdvisorMediaUpload key={key} edited file={copy} remaining={remaining} onInsert={insert} />} />
            {canUpload && !reviewInfo(file).invalid && (
              <AdvisorMediaUpload file={file} remaining={remaining} onInsert={insert} />
            )}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              {([
                ["الكاميرا", Camera, "image/*", true],
                ["الصور", Images, "image/*", false],
                ["الفيديو", Video, "video/*", false],
                ["الملفات", FileText, ".pdf,.txt,.csv,.md,image/*,video/*", false],
              ] as const).map(([label, Icon, accept, camera]) => (
                <div key={label}>
                  <button type="button" className="flex min-h-16 w-full items-center justify-center gap-2 rounded-xl bg-slate-800 text-sm"
                    onClick={() => {
                      setError("");
                      if (camera && hasNativeCamera()) void takePhoto();
                      else document.getElementById(title + label)?.click();
                    }}>
                    <Icon aria-hidden size={20} className="text-cyan-300" /> {label}
                  </button>
                  <input hidden id={title + label} type="file" accept={accept} capture={camera ? "environment" : undefined}
                    aria-label={label} onChange={event => {
                      const selected = event.target.files?.[0];
                      event.target.value = "";
                      if (selected) setFile(selected);
                    }} />
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs leading-5 text-slate-300">{canUpload
              ? "عدّل الصور وشارك الملفات من جهازك أو احفظ الأصل أو النسخة المعدّلة في تخزين منشأتك. لا يتم الرفع تلقائيًا."
              : "يمكنك تعديل الصور وحفظها ومشاركة الملفات من جهازك. الحفظ في مَدار غير متاح لهذا الحساب حاليًا."}</p>
            {error && <p role="alert">{error}</p>}
          </>
        )}
      </dialog>
    </>
  );
}
