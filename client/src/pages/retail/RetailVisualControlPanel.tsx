import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Camera, CheckCircle2, Loader2, RefreshCw, ScanLine, ShieldCheck } from "lucide-react";
import { trpc } from "@/lib/trpc";

function StateBadge({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return <span className={`rounded-full px-3 py-1 text-xs font-black ${ok ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}`}>{children}</span>;
}

export default function RetailVisualControlPanel({ closureId }: { closureId: string }) {
  const navigate = useNavigate();
  const [notice, setNotice] = useState("");
  const alerts = trpc.retailOperationalControls.closureAutomation.visual.ownerAlerts.useQuery(
    { closureId, status: "OPEN" },
    { enabled: Boolean(closureId), retry: 1 },
  );
  const captures = trpc.retailOperationalControls.closureAutomation.visual.captureQueue.useQuery(
    { closureId },
    { enabled: Boolean(closureId), retry: 1 },
  );
  const schedule = trpc.retailOperationalControls.closureAutomation.visual.scheduleInitialInventoryCapture.useMutation();

  const openAlerts = alerts.data ?? [];
  const captureQueue = captures.data ?? [];
  const critical = useMemo(
    () => openAlerts.filter((item: any) => String(item.severity) === "CRITICAL").length,
    [openAlerts],
  );
  const visualReady = !alerts.isLoading && !captures.isLoading && critical === 0 && captureQueue.length === 0;
  const busy = schedule.isPending;

  const refresh = async () => {
    await Promise.all([alerts.refetch(), captures.refetch()]);
  };

  const issueInventoryPass = async (inventoryPass: 1 | 2) => {
    setNotice("");
    try {
      const result = await schedule.mutateAsync({ closureId, inventoryPass });
      setNotice(`تم إصدار ${result.requestsIssued} طلب تصوير للجرد التأسيسي — الجولة ${inventoryPass}. لا يوجد تصوير بشري دوري بعد الجرد التأسيسي.`);
      await refresh();
    } catch (error: any) {
      setNotice(error?.message ?? "تعذر إصدار جولة الجرد البصري");
    }
  };

  return <section className="rounded-3xl border border-cyan-200 bg-cyan-50 p-5 md:p-6" dir="rtl">
    <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
      <div>
        <div className="flex items-center gap-2"><ScanLine className="h-5 w-5 text-cyan-800" /><h2 className="text-xl font-black text-slate-950">تنبيهات الجرد المرتبطة بالكاميرا</h2></div>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-700">الجرد البشري محصور في جولتين تأسيسيتين كحد أقصى. بعدهما تستقبل HRB ميتاداتا فقط، وتربط كل تنبيه بصنف وحركة مخزون أو عدم تطابق POS لمراجعة الجرد المستمر؛ لا تخزن فيديو الكاميرا ولا تستخدم التعرف على الوجوه أو اللوحات.</p>
      </div>
      <div className="flex items-center gap-2"><StateBadge ok={visualReady}>{visualReady ? "جاه بصرياً" : "تحت التحقق"}</StateBadge><button type="button" onClick={() => void refresh()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-cyan-200 bg-white px-3 text-sm font-bold"><RefreshCw className="h-4 w-4" />تحديث</button></div>
    </div>

    <div className="mt-5 grid gap-3 md:grid-cols-4">
      <div className="rounded-2xl border border-cyan-100 bg-white p-4"><p className="text-xs font-bold text-slate-500">تنبيهات مرئية مفتوحة</p><p className={`mt-2 text-2xl font-black ${openAlerts.length ? "text-amber-800" : "text-emerald-700"}`}>{openAlerts.length}</p></div>
      <div className="rounded-2xl border border-cyan-100 bg-white p-4"><p className="text-xs font-bold text-slate-500">حرجة</p><p className={`mt-2 text-2xl font-black ${critical ? "text-red-700" : "text-emerald-700"}`}>{critical}</p></div>
      <div className="rounded-2xl border border-cyan-100 bg-white p-4"><p className="text-xs font-bold text-slate-500">طلبات تصوير موجهة</p><p className="mt-2 text-2xl font-black text-slate-900">{captureQueue.length}</p></div>
      <div className="rounded-2xl border border-cyan-100 bg-white p-4"><p className="text-xs font-bold text-slate-500">وسائط محفوظة في HRB</p><p className="mt-2 text-2xl font-black text-emerald-700">0</p><p className="mt-1 text-[11px] text-slate-500">Metadata + hashes فقط</p></div>
    </div>

    <div className="mt-4 rounded-2xl border border-cyan-100 bg-white p-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"><div><h3 className="font-black text-slate-950">الجرد التأسيسي الموجّه</h3><p className="mt-1 text-xs leading-5 text-slate-500">شغّله بعد إنشاء المناطق الهندسية. الجولتان ليستا تصويراً دورياً؛ هما تأسيس أولي فقط، وبعد اكتمالهما يرفض الخادم إعادة الجرد البشري التأسيسي.</p></div><div className="flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={() => void issueInventoryPass(1)} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-cyan-800 px-4 text-sm font-bold text-white disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}جولة تأسيسية 1</button><button type="button" disabled={busy} onClick={() => void issueInventoryPass(2)} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-cyan-300 bg-white px-4 text-sm font-bold text-cyan-900 disabled:opacity-50"><Camera className="h-4 w-4" />جولة تأسيسية 2</button></div></div>
    </div>

    <div className="mt-4 grid gap-3 lg:grid-cols-2">
      <div className="rounded-2xl border border-cyan-100 bg-white p-4"><div className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-cyan-800" /><h3 className="font-black">عقد البوابات السبع</h3></div><ol className="mt-3 grid gap-2 text-xs leading-5 text-slate-600 sm:grid-cols-2"><li>1. Acquisition</li><li>2. Identity / Location</li><li>3. POS / Invoice</li><li>4. Inventory Movement</li><li>5. Accounting Settlement</li><li>6. Blind Dual Review</li><li>7. Final Control</li></ol><p className="mt-3 text-xs text-slate-500">البوابة السادسة تفصل RIGHT_BLIND وLEFT_BLIND، والقرار النهائي لا يصبح أخضر إلا إذا تطابق المساران مع البوابات المصدرية.</p></div>
      <div className="rounded-2xl border border-cyan-100 bg-white p-4"><h3 className="font-black">طابور الدليل الموجّه</h3>{captures.isLoading ? <p className="mt-3 text-sm text-slate-500">جارٍ القراءة…</p> : captureQueue.length === 0 ? <div className="mt-3 flex items-center gap-2 text-sm font-bold text-emerald-700"><CheckCircle2 className="h-4 w-4" />لا توجد طلبات تصوير معلقة.</div> : <div className="mt-3 space-y-2">{captureQueue.slice(0, 12).map((item: any) => <div key={item.request_id} className="rounded-xl border border-slate-100 p-3"><p className="font-bold text-slate-900">{item.purpose} · {item.angle} · {item.duration_seconds}ث</p><p className="mt-1 text-xs leading-5 text-slate-500">{item.instruction_ar}</p><p className="mt-1 text-[10px] text-slate-400">{item.status}</p></div>)}</div>}</div>
    </div>

    {openAlerts.length ? <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2"><AlertTriangle className="h-5 w-5 text-amber-800" /><h3 className="font-black text-amber-950">تنبيهات الجرد التي تحتاج مراجعة</h3></div><button type="button" onClick={() => navigate("/inventory")} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-amber-300 bg-white px-3 text-sm font-bold text-amber-900">فتح شاشة المخزون <ArrowLeft className="h-4 w-4" /></button></div><div className="mt-3 grid gap-2 md:grid-cols-2">{openAlerts.slice(0, 20).map((item: any) => <div key={item.alert_id} className="rounded-xl bg-white p-3"><p className="font-bold text-slate-900">{item.code}</p><p className="mt-1 text-xs text-slate-500">{item.severity} · الموقع {item.site_id}</p></div>)}</div></div> : null}
    {notice ? <p className="mt-4 rounded-xl border border-cyan-200 bg-white p-3 text-sm text-cyan-950">{notice}</p> : null}
  </section>;
}
