import { useState } from "react";
import { trpc } from "@/lib/trpc";

export function SandboxInvoicePanel() {
  const available = trpc.zatcaSandbox.available.useQuery(undefined, { retry: false });
  const submit = trpc.zatcaSandbox.submit.useMutation({ retry: false });
  const [mode, setMode] = useState<"reporting" | "clearance">("reporting");
  if (!available.data) return null;
  const receipt = submit.data;

  return (
    <section className="hrb-card p-4 space-y-3" dir="rtl">
      <h2 className="font-semibold">تجربة الفوترة مع الهيئة</h2>
      <p className="text-sm">يستخدم الاختبار عينة مستقلة عن فواتير العملاء.</p>
      <select aria-label="نوع فاتورة الاختبار" value={mode} disabled={submit.isPending}
        onChange={e => { setMode(e.target.value === "clearance" ? "clearance" : "reporting"); submit.reset(); }}>
        <option value="reporting">فاتورة مبسطة للإبلاغ</option>
        <option value="clearance">فاتورة قياسية للاعتماد</option>
      </select>
      <button className="mx-2 rounded border px-3 py-2" disabled={submit.isPending}
        onClick={() => submit.mutate(mode)}>
        {submit.isPending ? "جارٍ تجهيز العينة وإرسالها…" : "إرسال عينة إلى بيئة الهيئة التجريبية"}
      </button>
      <div aria-live="polite">
        {submit.error && <p>{submit.error.message}</p>}
        {receipt && <div>
          <p>{receipt.accepted ? "قبلت البيئة التجريبية العينة" : "لم تؤكد البيئة التجريبية قبول العينة"} · {receipt.httpStatus}</p>
          <p>معرّف العينة <bdi>{receipt.uuid}</bdi></p>
          {receipt.warnings.length > 0 && <p>التحذيرات {receipt.warnings.join("، ")}</p>}
          {receipt.errors.length > 0 && <p>الأخطاء {receipt.errors.join("، ")}</p>}
        </div>}
      </div>
    </section>
  );
}
