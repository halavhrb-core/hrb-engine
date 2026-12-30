import { useEffect, useId, useRef, useState } from "react";
import { FileText, ImageIcon, LoaderCircle, ScanText, ShieldCheck } from "lucide-react";

type Props = {
  file: File;
  remaining: number;
  onInsert: (text: string) => void;
  onDiscard: () => void;
};
type Detector = new () => {
  detect(image: HTMLImageElement): Promise<Array<{ rawValue: string }>>;
};

const previewLimit = 32000;
const format = new Intl.NumberFormat("ar-SA");
const button =
  "min-h-11 rounded-xl px-4 text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 disabled:opacity-50";

function fileKind(file: File) {
  const type = file.type.toLowerCase();
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (
    /^image\/(jpeg|png|webp|gif|avif|heic|heif)$/.test(type) ||
    (!type && /^(jpe?g|png|webp|gif|avif|heic|heif)$/.test(ext))
  )
    return "image";
  if (type === "application/pdf" || ext === "pdf") return "pdf";
  if (/^text\/(plain|csv|markdown)$/.test(type) || /^(txt|csv|md)$/.test(ext)) return "text";
  return null;
}

function prefix(text: string, length: number) {
  return text.slice(0, length).replace(/[\uD800-\uDBFF]$/, "");
}

class ReviewError extends Error {}

async function readPdf(file: File, signal: AbortSignal) {
  const data = new Uint8Array(await file.arrayBuffer());
  if (String.fromCharCode(...data.subarray(0, 5)) !== "%PDF-") {
    throw new ReviewError("تعذّر التحقق من صيغة PDF.");
  }
  const [pdf, worker] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
  ]);
  signal.throwIfAborted();
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  const job = pdf.getDocument({
    data,
    isEvalSupported: false,
    disableFontFace: true,
    useSystemFonts: false,
    useWorkerFetch: false,
    enableXfa: false,
    stopAtErrors: true,
  });
  let cleanup: Promise<void> | undefined;
  const destroy = () => {
    cleanup ??= job.destroy().catch(() => {});
  };
  const timer = setTimeout(destroy, 25000);
  signal.addEventListener("abort", destroy, { once: true });
  try {
    const doc = await job.promise;
    if (doc.numPages > 80) throw new ReviewError("اختر ملف PDF لا يتجاوز ٨٠ صفحة.");
    let text = "";
    for (let i = 1; i <= doc.numPages && text.length <= previewLimit; i++) {
      signal.throwIfAborted();
      const page = await doc.getPage(i);
      try {
        for (const item of (await page.getTextContent()).items) {
          if (!("str" in item)) continue;
          text += item.str + (item.hasEOL ? "\n" : " ");
          if (text.length > previewLimit) break;
        }
        text += "\n";
      } finally {
        page.cleanup();
      }
    }
    return text;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", destroy);
    destroy();
  }
}

async function readText(file: File) {
  const raw = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
  if (raw.includes("\0")) throw new ReviewError("تعذّرت قراءة الملف كنص. اختر ملفًا بترميز UTF-8.");
  return raw.replace(/\r\n?/g, "\n");
}

export default function EliasAttachment({ file, remaining, onInsert, onDiscard }: Props) {
  const kind = fileKind(file);
  const maxMB = kind === "image" ? 8 : kind === "pdf" ? 5 : 1;
  const invalid = !kind
    ? "اختر صورة أو ملف PDF أو TXT أو CSV أو MD."
    : !file.size
      ? "الملف فارغ. اختر ملفًا آخر."
      : file.size > maxMB * 1024 * 1024
        ? `يتجاوز حجم الملف الحد المسموح وهو ${format.format(maxMB)} م.ب.`
        : "";
  const Detector = typeof window !== "undefined" && (window as Window & { TextDetector?: Detector }).TextDetector;
  const image = useRef<HTMLImageElement>(null);
  const id = useId();
  const [url, setUrl] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(!invalid && kind !== "image");
  const [notice, setNotice] = useState("");
  const [text, setText] = useState("");
  const value = text.trim();
  const available = Math.max(0, remaining);
  const over = value.length > available;

  function showPreview(raw: string) {
    setText(prefix(raw, previewLimit).trim());
    setNotice(
      !raw.trim()
        ? "لم نعثر على نص مقروء. يمكنك كتابة وصف يدويًا."
        : raw.length > previewLimit
          ? "المعاينة جزئية لطول النص. راجع الجزء الذي تريد إضافته."
          : "",
    );
  }

  useEffect(() => {
    if (invalid || !kind) return;
    if (kind === "image") {
      const src = URL.createObjectURL(file);
      setUrl(src);
      return () => URL.revokeObjectURL(src);
    }
    const controller = new AbortController();
    const { signal } = controller;
    const task = kind === "pdf" ? readPdf(file, signal) : readText(file);
    task
      .then((raw) => {
        if (!signal.aborted) showPreview(raw);
      })
      .catch((error) => {
        if (!signal.aborted)
          setNotice(
            error instanceof ReviewError
              ? error.message
              : kind === "pdf"
                ? "تعذّرت قراءة الملف. اختر PDF نصيًا غير محمي أو اكتب وصفًا."
                : "تعذّرت قراءة النص. اختر ملفًا بترميز UTF-8 أو اكتب وصفًا.",
          );
      })
      .finally(() => {
        if (!signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [file, invalid, kind]);

  async function scan() {
    const source = image.current;
    if (!source || !Detector || busy) return;
    setBusy(true);
    setNotice("");
    try {
      const lines = await new Detector().detect(source);
      if (source !== image.current) return;
      const result = lines
        .map((line) => line.rawValue)
        .join("\n")
        .trim();
      if (result) showPreview([text, result].filter(Boolean).join("\n"));
      else setNotice("لم يظهر نص واضح في الصورة. يمكنك وصفها يدويًا.");
    } catch {
      if (source === image.current) setNotice("تعذّرت قراءة الصورة. يمكنك وصفها يدويًا.");
    } finally {
      if (source === image.current) setBusy(false);
    }
  }

  const Icon = kind === "image" ? ImageIcon : FileText;
  return (
    <div dir="rtl" className="min-w-0 space-y-3 text-sm text-slate-100">
      <div className="flex items-center gap-3 rounded-2xl border border-slate-700 bg-slate-900 p-3">
        <Icon aria-hidden className="size-5 shrink-0 text-cyan-300" />
        <bdi className="min-w-0 flex-1 truncate" title={file.name}>
          {file.name}
        </bdi>
        <span className="shrink-0 text-xs text-slate-400">{format.format(Math.ceil(file.size / 1024))} ك.ب</span>
      </div>
      <p className="flex gap-2 leading-6 text-slate-300">
        <ShieldCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-cyan-300" />
        يبقى الملف على جهازك. ستُضاف إلى المسودة الكلمات التي تراجعها فقط.
      </p>
      {invalid ? (
        <p role="alert" className="text-amber-200">
          {invalid}
        </p>
      ) : (
        <>
          {url && (
            <div className="space-y-2">
              <img
                ref={image}
                src={url}
                alt="معاينة الصورة المختارة"
                onLoad={() => setLoaded(true)}
                onError={() => {
                  setLoaded(false);
                  setUrl("");
                  setNotice("تعذّر عرض الصورة. يمكنك وصفها أو اختيار صورة أخرى.");
                }}
                className="max-h-[25dvh] w-full rounded-xl bg-slate-950 object-contain"
              />
              {loaded && Detector && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={scan}
                  className={`${button} inline-flex items-center gap-2 bg-cyan-300/10 text-cyan-300`}
                >
                  <ScanText aria-hidden className="size-4" /> استخراج النص من الصورة
                </button>
              )}
            </div>
          )}
          <div role="status" className="text-amber-200 empty:hidden">
            {busy ? (
              <span className="flex items-center gap-2 text-cyan-300">
                <LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin" /> جارٍ استخراج النص…
              </span>
            ) : (
              notice
            )}
          </div>
          <div className="space-y-2">
            <label htmlFor={id} className="block font-medium">
              {kind === "image" ? "وصف الصورة أو النص المستخرج" : "راجع النص وعدّله"}
            </label>
            <textarea
              id={id}
              dir={text ? "auto" : "rtl"}
              rows={kind === "image" ? 3 : 5}
              value={text}
              disabled={busy}
              aria-describedby={id + "-count"}
              aria-invalid={over}
              onChange={(event) => setText(event.target.value)}
              placeholder={
                kind === "image" ? "ما الذي تريد أن يعرفه إلياس عن الصورة؟" : "اكتب أو الصق الجزء الذي تحتاجه…"
              }
              className="block w-full resize-y rounded-xl border border-slate-600 bg-slate-900 p-3 text-base leading-7 text-white placeholder:text-slate-400 focus:border-cyan-300 focus:outline-none focus:ring-1 focus:ring-cyan-300"
            />
            <p id={id + "-count"} className={over || !available ? "text-amber-200" : "text-slate-400"}>
              {!available
                ? "المسودة ممتلئة. اختصرها أولًا."
                : over
                  ? `اختصر النص بمقدار ${format.format(value.length - available)} حرفًا ليتّسع في المسودة.`
                  : `${format.format(value.length)} من ${format.format(available)} حرفًا متاحًا`}
            </p>
            {over && available > 0 && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setText(prefix(value, available))}
                className={`${button} bg-cyan-300/10 text-cyan-300`}
              >
                الاحتفاظ بأول {format.format(available)} حرفًا
              </button>
            )}
          </div>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {!invalid && (
          <button
            type="button"
            disabled={busy || !value || over}
            onClick={() => onInsert(value)}
            className={`${button} flex-1 bg-cyan-300 text-slate-950 hover:bg-cyan-200`}
          >
            إضافة النص إلى المسودة
          </button>
        )}
        <button type="button" onClick={onDiscard} className={`${button} bg-slate-800 hover:bg-slate-700`}>
          إلغاء
        </button>
      </div>
    </div>
  );
}
