import { useEffect, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import PrivateMediaAccess from "./PrivateMediaAccess";
import { mediaLabel, tenantMediaEligible, transferTenantMedia } from "./tenantMediaTransfer.ts";

export default function AdvisorMediaUpload({ file, remaining, onInsert, edited = false }: {
  edited?: boolean;
  file: File;
  remaining: number;
  onInsert: (text: string) => void;
}) {
  const { client } = trpc.useUtils();
  const active = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [ref, setRef] = useState("");
  useEffect(() => () => active.current?.abort(), []);
  if (!tenantMediaEligible(file)) return (
    <p className="text-xs leading-5 text-slate-300">رفع الملفات متاح لملفات PDF حتى ٥ م.ب. والصور الأصلية JPEG وPNG وWebP حتى ٨ م.ب. والنسخ المعدّلة وفيديو MP4 وMOV وWebM حتى ١٦ م.ب.</p>
  );
  const label = mediaLabel(ref);
  async function upload() {
    if (active.current || ref) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setNotice("");
    const timer = setTimeout(() => controller.abort(), 120000);
    try {
      const receipt = await transferTenantMedia(file, {
        prepare: input => client.storagePresign.prepareAdvisorMedia.mutate(input, { signal: controller.signal }),
        confirm: input => client.storagePresign.confirmAdvisorMedia.mutate(input, { signal: controller.signal }),
      }, controller.signal);
      setRef(receipt);
    } catch (error) {
      const code = (error as { data?: { code?: string } })?.data?.code;
      setNotice(code === "FORBIDDEN" || code === "UNAUTHORIZED" ? "تحقّق من دخولك وصلاحيات المنشأة."
        : code === "PRECONDITION_FAILED" ? "يلزم اعتماد المنشأة وتهيئة التخزين الخاص."
        : "تعذّر تأكيد حفظ الملف. لم يُضف مرجع إلى المسودة.");
    } finally {
      clearTimeout(timer);
      active.current = null;
      setBusy(false);
    }
  }
  return (
    <section className="space-y-2 rounded-xl border border-slate-600 p-3 text-sm">
      <p>حفظ {edited ? "النسخة المعدّلة" : "الأصل"} في تخزين المنشأة الخاص. لا يستقبل إلياس الملف أو اسمه أو رابطًا إليه، ولا يقرأ محتواه.</p>
      {ref ? (
        <>
          <p role="status">تحقّق الخادم من حفظ الملف. مرجعك الخاص <bdi dir="ltr" className="block select-all break-all">{ref}</bdi></p>
          <PrivateMediaAccess reference={ref} />
          <button type="button" disabled={label.length > remaining}
            className="min-h-11 w-full rounded-xl bg-teal-200 text-slate-950 disabled:opacity-50"
            onClick={() => onInsert(label)}>إضافة المرجع فقط إلى المسودة</button>
          {label.length > remaining && <p>المسودة ممتلئة. انسخ المرجع قبل الإغلاق.</p>}
        </>
      ) : (
        <button type="button" disabled={busy} onClick={upload}
          className="min-h-11 w-full rounded-xl bg-teal-200 text-slate-950 disabled:opacity-50">
          {busy ? "جارٍ الحفظ والتحقق…" : edited ? "رفع النسخة المعدّلة إلى المنشأة" : "رفع الملف الأصلي إلى المنشأة"}
        </button>
      )}
      {notice && <p role="alert">{notice}</p>}
    </section>
  );
}
