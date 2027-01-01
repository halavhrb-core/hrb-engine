import { type ReactNode, useEffect, useState } from "react";
import { canShareFile, drawPhoto, original } from "./eliasMedia.ts";

const control = "inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-600 px-3 text-sm text-cyan-100 disabled:opacity-50 aria-pressed:bg-cyan-900";

export function DeviceShare({ file }: { file: File }) {
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  if (typeof navigator === "undefined" || !canShareFile(file, navigator)) return (
    <p className="text-xs leading-5 text-slate-300">المشاركة من هذا المتصفح غير متاحة لهذا الملف. يمكنك مشاركته من جهازك.</p>
  );
  async function share() {
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      await navigator.share({ files: [file] });
      setNotice("تابع حالة الإرسال في التطبيق الذي اخترته.");
    } catch (error) {
      setNotice(error instanceof DOMException && error.name === "AbortError"
        ? "أُلغيت المشاركة." : "تعذّرت المشاركة. جرّب من تطبيق الملفات.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-1">
      <button type="button" disabled={busy} onClick={share} className={control}>مشاركة الملف عبر الجهاز</button>
      <p className="text-xs leading-5 text-slate-300">اختر التطبيق والمستلم بنفسك. لن يُرفق الملف بمحادثة إلياس.</p>
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}

type Copy = { file: File; url: string; width: number; height: number; edit: typeof original };

export function PhotoTools({ source, file, renderUpload }: { source: HTMLImageElement; file: File; renderUpload?: (file: File, key: string) => ReactNode }) {
  const [edit, setEdit] = useState(original);
  const [copy, setCopy] = useState<Copy>();
  const [error, setError] = useState(false);
  const changed = edit.turns !== 0 || edit.flip || edit.square;
  useEffect(() => {
    setCopy(undefined);
    setError(false);
    if (!changed) return;
    let active = true;
    let url = "";
    try {
      const canvas = drawPhoto(source, edit);
      const { width, height } = canvas;
      canvas.toBlob(blob => {
        canvas.width = canvas.height = 0;
        if (!active) return;
        if (!blob?.size) { setError(true); return; }
        const file = new File([blob], "madar-photo.png", { type: "image/png" });
        url = URL.createObjectURL(file);
        setCopy({ file, url, width, height, edit });
      }, "image/png");
    } catch {
      setError(true);
    }
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [edit, source, changed]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2" role="group" aria-label="تعديل الصورة">
        <button type="button" className={control}
          onClick={() => setEdit({ ...edit, turns: (edit.turns + 1) % 4 })}>تدوير ٩٠°</button>
        <button type="button" className={control} aria-pressed={edit.flip}
          onClick={() => setEdit({ ...edit, flip: !edit.flip })}>عكس أفقي</button>
        <button type="button" className={control} aria-pressed={edit.square}
          onClick={() => setEdit({ ...edit, square: !edit.square })}>قصّ مربع من الوسط</button>
        {changed && <button type="button" className={control} onClick={() => setEdit(original)}>استعادة الأصل</button>}
      </div>
      {!changed && (
        <>
          <a className={control} download={file.name} href={source.src}>حفظ الصورة الأصلية</a>
          <DeviceShare file={file} />
        </>
      )}
      {changed && (error ? <p role="alert">تعذّر تجهيز النسخة. جرّب صورة أصغر.</p> : !copy || copy.edit !== edit ?
        <p role="status">جارٍ تجهيز النسخة…</p> : (
          <>
            <img alt="معاينة النسخة المعدّلة" className="max-h-[30dvh] w-full rounded-xl bg-slate-950 object-contain" src={copy.url} />
            <p className="text-xs text-slate-300">نسخة ثابتة بصيغة PNG بحجم <bdi>{copy.width} × {copy.height}</bdi> بكسل. تبقى الصورة الأصلية كما هي.</p>
            <a className={control} download={copy.file.name} href={copy.url}>حفظ النسخة المعدّلة</a>
            <DeviceShare key={copy.url} file={copy.file} />
            {renderUpload?.(copy.file, copy.url)}
          </>
        ))}
    </div>
  );
}
