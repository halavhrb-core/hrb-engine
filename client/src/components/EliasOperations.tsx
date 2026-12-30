import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Activity, CheckCircle2, ClipboardList, Loader2, TriangleAlert } from "lucide-react";
import { trpc } from "@/lib/trpc";

type Action = "check" | "maintenance" | "connections";
const label = { check: "فحص فقط", maintenance: "فحص وصيانة", connections: "فحص الربط" };
const setup = (value: boolean | null) => value === null ? "تعذّر التحقق" : value ? "مهيّأ" : "غير مهيّأ";

// Keep the receipt and pending lock when the sheet closes or the user visits
// another tool. The owner console keys this provider by authenticated owner.
function useOwnerOperation() {
  const call = trpc.ownerExecution.runElias.useMutation({ retry: false });
  const lock = useRef(false);
  const [working, setWorking] = useState<Action | null>(null);
  const [receipt, setReceipt] = useState<Awaited<ReturnType<typeof call.mutateAsync>> | null>(null);
  const [error, setError] = useState("");
  const [denied, setDenied] = useState(false);
  async function run(action: Action) {
    if (lock.current || denied) return;
    lock.current = true;
    setWorking(action);
    setError("");
    setReceipt(null);
    try {
      const result = await call.mutateAsync({ action, confirmed: true });
      if (result.action !== action || result.bridge !== "HRB_OWNER_OPS_V1" || !result.jobId) {
        throw new Error("Unexpected receipt");
      }
      setReceipt(result);
    } catch (failure) {
      const code = (failure as { data?: { code?: string } })?.data?.code;
      if (code === "UNAUTHORIZED" || code === "FORBIDDEN") setDenied(true);
      else if (code === "PRECONDITION_FAILED") setError("قناة التنفيذ غير مهيأة. راجع المكونات من قائمة الإضافة.");
      else if (code === "CONFLICT") setError("يوجد طلب مماثل قيد التنفيذ. انتظر النتيجة.");
      else setError(action === "maintenance"
        ? "لم يصل إيصال مؤكد. افتح «فحص الربط» للتحقق من آخر صيانة قبل تكرارها."
        : "لم تكتمل قراءة النتيجة. تأكد من الاتصال وأعد الفحص.");
    } finally {
      setWorking(null);
      lock.current = false;
    }
  }
  return { working, denied, error, receipt, run };
}

const Operations = createContext<ReturnType<typeof useOwnerOperation> | null>(null);

export function EliasOperationsProvider({ children }: { children: ReactNode }) {
  const value = useOwnerOperation();
  return <Operations.Provider value={value}>{children}</Operations.Provider>;
}

const releases = {
  VERIFIED_LIVE: "نسخة مَدار مطابقة وقاعدة البيانات تستجيب",
  DIFFERENT: "نسخة مَدار تختلف عن المستودع",
  UNVERIFIED: "تعذّر تأكيد نسخة مَدار",
  HEALTH_UNVERIFIED: "لم تتأكد جاهزية مَدار",
};

function Finding({ ok, children }: { ok: boolean; children: ReactNode }) {
  const Icon = ok ? CheckCircle2 : TriangleAlert;
  return <li className="flex items-start gap-2 py-1.5">
    <Icon size={17} aria-hidden className={ok ? "mt-1 shrink-0 text-teal-200" : "mt-1 shrink-0 text-amber-300"} />
    <span>{children}</span>
  </li>;
}

export default function EliasOperations({ onDenied }: { onDenied: () => void }) {
  const ops = useContext(Operations);
  const [confirm, setConfirm] = useState(false);
  const [canConfirm, setCanConfirm] = useState(false);
  const review = useRef<HTMLHeadingElement>(null);
  const maintenance = useRef<HTMLButtonElement>(null);
  const restoring = useRef(false);
  // On a phone the new confirmation can land under the previous tap.
  // Never let a double-tap on the opener confirm a maintenance write.
  useLayoutEffect(() => {
    if (!confirm) {
      setCanConfirm(false);
      if (restoring.current) maintenance.current?.focus();
      restoring.current = false;
      return;
    }
    review.current?.focus();
    const timer = window.setTimeout(() => setCanConfirm(true), 650);
    return () => window.clearTimeout(timer);
  }, [confirm]);
  useEffect(() => { if (ops?.denied) onDenied(); }, [ops?.denied, onDenied]);
  if (!ops || ops.denied) return <p role="alert">افتح المحادثة من حساب مالك مَدار.</p>;
  const { working, receipt, error, run } = ops;
  const primary = "inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-teal-200 px-4 py-3 font-bold text-slate-950 hover:bg-teal-100";
  return (
    <section className="space-y-3 pb-2 text-sm leading-6" aria-label="عمليات المالك">
      <p className="text-slate-200">افحص مَدار ودِيوان، أو اختر «فحص الربط» لمراجعة صلاحيات الحسابات والدخول وآخر صيانة.</p>
      <p className="text-xs leading-5 text-slate-300">يستقبل n8n نوع العملية فقط مع توقيع الخادم. تظل رسائلك ومرفقاتك خارج الطلب.</p>
      {working ? (
        <div role="status" className="flex min-h-16 items-center gap-3 rounded-2xl bg-slate-800 p-3">
          <Loader2 aria-hidden className="size-5 animate-spin text-teal-200" />
          {working === "connections" ? "جارٍ فحص الربط دون تغيير الإعدادات…" : working === "check" ? "جارٍ فحص المنصتين…" : "جارٍ الفحص وتحديث سجل صيانة مَدار…"}
        </div>
      ) : confirm ? (
        <div className="space-y-3 rounded-2xl border border-amber-300/40 p-3">
          <h4 ref={review} tabIndex={-1} aria-describedby="elias-review-notice" className="font-bold text-amber-100">تحديث سجل صيانة مَدار؟</h4>
          <p id="elias-review-notice">ستُفحص المنصتان ويُسجّل فحص الخادم وإعدادات الدخول في بند المتابعة الداخلي لمَدار. لن تُرسل رسالة إلى فني.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={primary + " flex-1 disabled:opacity-50"} disabled={!canConfirm} onClick={() => { setConfirm(false); void run("maintenance"); }}>تأكيد الفحص والتسجيل</button>
            <button type="button" className="min-h-12 rounded-xl bg-slate-800 px-4" onClick={() => { restoring.current = true; setConfirm(false); }}>إلغاء</button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={primary} onClick={() => void run("check")}>
            <Activity aria-hidden size={18}/>فحص فقط
          </button>
          <button type="button" className="min-h-12 rounded-2xl border border-teal-200/60 px-2 text-teal-100 hover:bg-slate-800"
            onClick={() => void run("connections")}>فحص الربط</button>
          <button ref={maintenance} type="button" className="col-span-2 inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-slate-600 px-3 py-3 font-semibold hover:bg-slate-800"
            onClick={() => setConfirm(true)}>
            <ClipboardList aria-hidden size={18}/>فحص وتسجيل صيانة
          </button>
        </div>
      )}
      {error && <p role="alert" className="rounded-xl bg-amber-400/10 p-3 text-amber-100">{error}</p>}
      {receipt && !confirm && <div role="status" className="rounded-2xl border border-slate-700 bg-slate-950/50 p-3">
        <div className="flex items-center justify-between gap-2 border-b border-slate-700 pb-2">
          <strong>إيصال العملية <bdi>{receipt.jobId}</bdi></strong>
          <span className="text-xs text-slate-300">{label[receipt.action]}</span>
        </div>
        {receipt.action === "connections" && (
          <div className="space-y-2 border-b border-slate-700 py-3">
            <div className="space-y-1 rounded-xl bg-slate-900 p-3">
              <strong>صلاحيات الربط</strong>
              <ul>
                <Finding ok={true}>نفّذ n8n هذا الفحص من حساب المالك.</Finding>
                <Finding ok={receipt.connections.github === "READ_VISIBLE" || receipt.connections.github === "PUSH_VISIBLE"}>
                  {receipt.connections.github === "PUSH_VISIBLE" ? "حساب GitHub يستطيع رفع التغييرات إلى مستودع مَدار."
                    : receipt.connections.github === "READ_VISIBLE" ? "ثبتت قراءة مستودع مَدار. لم يثبت إذن الرفع."
                      : "تعذّر التحقق من صلاحية حساب GitHub."}
                </Finding>
              </ul>
              <p className="text-xs leading-5 text-slate-300">يقرأ إلياس حالة المستودع فقط. يحتاج نشر إصدار جديد إلى موافقتك.</p>
              <a href="https://github.com/halavhrb-core/hrb-engine/tree/hrb-phase3-orchestration" referrerPolicy="no-referrer" rel="noopener noreferrer" target="_blank"
                className="inline-flex min-h-11 items-center font-semibold text-teal-200">مراجعة مستودع مَدار ↗</a>
            </div>
            <p>آخر فحص صيانة مسجّل · <bdi>{receipt.connections.previous ?? "غير متحقق"}</bdi></p>
            <div className="space-y-1 rounded-xl bg-slate-900 p-3">
              <strong>إعدادات الدخول</strong>
              {([
                ["Google", receipt.connections.google], ["Microsoft", receipt.connections.microsoft],
                ["رمز البريد", receipt.connections.email], ["رمز الجوال", receipt.connections.phone],
              ] as const).map(([provider, value]) => (
                <div key={provider} className="flex flex-wrap justify-between gap-x-2">
                  <bdi>{provider}</bdi>
                  <span className={value === true ? "text-teal-200" : "text-amber-200"}>{setup(value)}</span>
                </div>
              ))}
              <p className="pt-1 text-xs leading-5 text-slate-300">هذا فحص إعدادات فقط. لم يُرسل رمز ولم تُجرّب جلسة دخول.</p>
            </div>
            <div className="space-y-1 rounded-xl bg-slate-900 p-3">
              <strong>تفويض النشر · فحص <bdi>{receipt.connections.probe}</bdi></strong>
              <ul>
                <Finding ok={receipt.connections.service}>{receipt.connections.service ? "أمكنت قراءة خدمة مَدار" : "لم تثبت قراءة الخدمة بحساب النشر"}</Finding>
                <Finding ok={receipt.connections.update}>{receipt.connections.update ? "ثبت إذن تحديث الخدمة" : "لم يثبت إذن تحديث الخدمة"}</Finding>
                <Finding ok={receipt.connections.buildList}>{receipt.connections.buildList ? "أمكنت قراءة مشغّلات البناء" : "لم تثبت قراءة مشغّلات البناء"}</Finding>
              </ul>
              <p className="text-xs leading-5 text-slate-300">{!receipt.connections.update && "راجع ربط حساب Google Cloud في n8n. "}لم يبدأ بناء أو نشر.</p>
            </div>
            <a href="/admin/integrations" target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
              className="flex min-h-11 items-center justify-center rounded-xl bg-slate-800 text-teal-100">فتح إدارة الربط ↗</a>
          </div>
        )}
        <ul className="py-1">
          <Finding ok={receipt.release === "VERIFIED_LIVE"}>{releases[receipt.release]}</Finding>
          <Finding ok={receipt.loginPage && receipt.ownerPage}>{receipt.loginPage && receipt.ownerPage ? "استجابت صفحتا الدخول والمالك" : "تحتاج صفحات الدخول إلى مراجعة"}</Finding>
          <Finding ok={receipt.guestDenied}>{receipt.guestDenied ? "محادثة المالك محمية من الزوار" : "لم تتأكد حماية المحادثة"}</Finding>
          <Finding ok={!!receipt.officeSha}>{receipt.officeSha ? <>واجهة دِيوان تستجيب · <bdi>{receipt.officeSha.slice(0, 12)}</bdi></> : "لم تتأكد استجابة دِيوان"}</Finding>
        </ul>
        {receipt.officeSha && <a href="https://office.hrb.it.com/" referrerPolicy="no-referrer" rel="noopener noreferrer" target="_blank"
          className="mb-2 flex min-h-11 items-center justify-center rounded-xl bg-slate-800 text-teal-100">فتح دليل خدمات دِيوان ↗</a>}
        {receipt.action === "maintenance" && <p className="border-t border-slate-700 pt-2">
          سُجّل فحص الصيانة <bdi>{receipt.maintenanceId}</bdi> في البند <bdi>{receipt.ticket}</bdi>.
          {receipt.maintenanceState === "PARTIAL" && <span className="text-amber-200"> بعض نتائج الفحص غير مكتملة.</span>}
        </p>}
      </div>}
    </section>
  );
}
