import { useEffect, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { readPrivateMedia } from "./tenantMediaTransfer.ts";

// Only a user action requests a fresh, uploader-scoped grant. No remote URL
// enters rendered links, messages, local storage, or conversation history.
export default function PrivateMediaAccess({ reference }: { reference: string }) {
  const { client } = trpc.useUtils();
  const active = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [preview, setPreview] = useState<{file: File; url: string}>();
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (!preview) return;
    const expire = setTimeout(() => setPreview(undefined), 300000);
    return () => { clearTimeout(expire); URL.revokeObjectURL(preview.url); };
  }, [preview]);

  async function open() {
    if (active.current || preview) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError(false);
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
      const file = await readPrivateMedia(reference,
        input => client.storagePresign.readAdvisorMedia.mutate(input, { signal: controller.signal }),
        controller.signal);
      if (!controller.signal.aborted) setPreview({ file, url: URL.createObjectURL(file) });
    } catch {
      setError(true);
    } finally {
      clearTimeout(timer);
      active.current = null;
      setBusy(false);
    }
  }

  return (
    <section className="my-2 space-y-2 rounded-xl bg-slate-950 p-2 text-sm text-white">
      <p className="text-xs text-slate-300">مرفق خاص · {reference.slice(-8)}</p>
      {preview ? (
        <>
          {preview.file.type.startsWith("image/") &&
            <img src={preview.url} alt="معاينة المرفق الخاص" className="max-h-[32dvh] w-full rounded-lg object-contain" />}
          {preview.file.type.startsWith("video/") &&
            <video src={preview.url} muted playsInline controls preload="metadata" aria-label="معاينة الفيديو الخاص" className="max-h-[32dvh] w-full rounded-lg" />}
          <div className="flex flex-wrap gap-2">
            <a download={preview.file.name} href={preview.url} className="inline-flex min-h-11 items-center rounded-lg bg-teal-200 px-3 text-slate-950">
              {preview.file.type === "application/pdf" ? "تنزيل ملف PDF" : "تنزيل نسخة"}
            </a>
            <button type="button" onClick={() => setPreview(undefined)} className="min-h-11 px-3">إغلاق المرفق</button>
          </div>
        </>
      ) : (
        <button type="button" disabled={busy} onClick={open} className="min-h-11 rounded-lg border border-slate-400 px-3">
          {busy ? "جارٍ التحقق…" : "فتح المرفق الخاص"}
        </button>
      )}
      {error && <p role="alert">تعذّر فتح المرفق. استخدم الحساب والمنشأة اللذين رفعت الملف من خلالهما.</p>}
    </section>
  );
}
