import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardCheck, Copy, Link2, Loader2, MapPinned, PlayCircle, RefreshCw, TimerReset } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { trpc } from "@/lib/trpc";

type SiteType = "STORE" | "WAREHOUSE" | "VEHICLE";
const defaultSources = ["PHYSICAL", "INVENTORY", "POS", "ACCOUNTING"] as const;
const defaultConnectors = ["SHAMEL", "GENERIC_POS", "ONVIF_NVR"] as const;

function Btn({ children, onClick, disabled, tone = "primary" }: { children: React.ReactNode; onClick: () => void; disabled?: boolean; tone?: "primary" | "secondary" | "danger" }) {
  const cls = tone === "primary" ? "bg-blue-700 text-white" : tone === "danger" ? "border border-red-200 text-red-700" : "border border-slate-200 bg-white text-slate-800";
  return <button type="button" onClick={onClick} disabled={disabled} className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold disabled:opacity-50 ${cls}`}>{children}</button>;
}

export default function RetailClosurePanel({ owner }: { owner: boolean }) {
  const navigate = useNavigate();
  const closureId = new URLSearchParams(window.location.search).get("closure") ?? "";
  const [businessLabel, setBusinessLabel] = useState("");
  const [activationLink, setActivationLink] = useState("");
  const [siteType, setSiteType] = useState<SiteType>("STORE");
  const [siteRef, setSiteRef] = useState("");
  const [siteName, setSiteName] = useState("");
  const [canonicalId, setCanonicalId] = useState("");
  const [message, setMessage] = useState("");

  const sessions = trpc.retailOperationalControls.closureAutomation.listSessions.useQuery(undefined, { enabled: owner && !closureId });
  const summary = trpc.retailOperationalControls.closure.summary.useQuery({ closureId }, { enabled: Boolean(closureId) });
  const plan = trpc.retailOperationalControls.closure.listPlan.useQuery({ closureId }, { enabled: Boolean(closureId) });
  const tasks = trpc.retailOperationalControls.closure.myTaskQueue.useQuery({ closureId }, { enabled: Boolean(closureId) });
  const eta = trpc.retailOperationalControls.closureAutomation.estimateRemaining.useQuery({ closureId, minimumSamplesPerTeam: 3 }, { enabled: Boolean(closureId) });

  const createSession = trpc.retailOperationalControls.closure.createSession.useMutation();
  const addSite = trpc.retailOperationalControls.closure.addSite.useMutation();
  const seedZones = trpc.retailOperationalControls.closureAutomation.seedDefaultZones.useMutation();
  const seedTasks = trpc.retailOperationalControls.closure.seedTasks.useMutation();
  const setCutoff = trpc.retailOperationalControls.closure.setSourceCutoff.useMutation();
  const reconcile = trpc.retailOperationalControls.closure.reconcile.useMutation();
  const verifySite = trpc.retailOperationalControls.closureAutomation.verifySiteFromEvidence.useMutation();
  const finalize = trpc.retailOperationalControls.closure.finalize.useMutation();
  const setTaskStatus = trpc.retailOperationalControls.closure.setTaskStatus.useMutation();

  const refresh = async () => {
    if (!closureId) { await sessions.refetch(); return; }
    await Promise.all([summary.refetch(), plan.refetch(), tasks.refetch(), eta.refetch()]);
  };
  const busy = createSession.isPending || addSite.isPending || seedZones.isPending || seedTasks.isPending || setCutoff.isPending || reconcile.isPending || verifySite.isPending || finalize.isPending || setTaskStatus.isPending;
  const openProblems = useMemo(() => (plan.data?.discrepancies ?? []).filter((item: any) => ["OPEN", "REVIEW_REQUIRED"].includes(String(item.status))), [plan.data]);

  const startSession = async () => {
    if (!businessLabel.trim()) return;
    setMessage("");
    try {
      const result = await createSession.mutateAsync({
        businessLabel: businessLabel.trim(),
        requiredSources: [...defaultSources],
        requiredConnectors: [...defaultConnectors],
        bootstrapExpiresInHours: 48,
      });
      setActivationLink(`${window.location.origin}${result.activationPath}`);
      navigate(`/retail/operations?closure=${encodeURIComponent(result.closureId)}`, { replace: true });
    } catch (error: any) { setMessage(error?.message ?? "تعذر إنشاء جلسة الإقفال"); }
  };

  const addClosureSite = async () => {
    if (!closureId || !siteRef.trim() || !siteName.trim()) return;
    setMessage("");
    const id = canonicalId ? Number(canonicalId) : undefined;
    try {
      await addSite.mutateAsync({
        closureId,
        siteRef: siteRef.trim(),
        siteType,
        displayName: siteName.trim(),
        branchId: siteType === "STORE" ? id : undefined,
        warehouseId: siteType === "WAREHOUSE" ? id : undefined,
        vehicleId: siteType === "VEHICLE" ? id : undefined,
      });
      setSiteRef(""); setSiteName(""); setCanonicalId("");
      await refresh();
    } catch (error: any) { setMessage(error?.message ?? "تعذر إضافة الموقع"); }
  };

  if (!owner && !closureId) return null;

  if (!closureId) {
    return <section className="rounded-3xl border border-blue-200 bg-blue-50 p-5 md:p-6" dir="rtl">
      <div className="flex items-start gap-3"><Link2 className="mt-1 h-6 w-6 text-blue-700" /><div className="flex-1"><h2 className="text-xl font-black text-slate-950">إقفال سوبرماركت بالأدلة</h2><p className="mt-2 text-sm leading-6 text-slate-700">ينشئ رابطاً مؤقتاً لمنشأة واحدة. الإعداد الافتراضي يتطلب الجرد الفعلي + المخزون + POS + المحاسبة، ويشترط إيصالات قراءة فعلية من الشامل وPOS وNVR قبل الإقفال النهائي.</p><div className="mt-4 flex flex-col gap-3 sm:flex-row"><input value={businessLabel} onChange={event => setBusinessLabel(event.target.value)} placeholder="اسم المنشأة" maxLength={160} className="min-h-11 flex-1 rounded-xl border border-blue-200 bg-white px-3 text-sm" /><Btn onClick={() => void startSession()} disabled={!businessLabel.trim() || createSession.isPending}>{createSession.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}إنشاء رابط التشغيل</Btn></div>{activationLink ? <div className="mt-4 rounded-xl border border-emerald-200 bg-white p-3"><p className="text-xs font-bold text-emerald-800">الرابط يظهر مرة واحدة فقط</p><div className="mt-2 flex gap-2"><input readOnly value={activationLink} className="min-h-10 flex-1 rounded-lg border border-slate-200 px-3 text-xs" /><Btn tone="secondary" onClick={() => void navigator.clipboard.writeText(activationLink)}><Copy className="h-4 w-4" />نسخ</Btn></div></div> : null}</div></div>
      {(sessions.data ?? []).length ? <div className="mt-5 grid gap-2 md:grid-cols-2">{sessions.data?.map((item: any) => <button type="button" key={item.closure_id} onClick={() => navigate(`/retail/operations?closure=${encodeURIComponent(item.closure_id)}`)} className="rounded-xl border border-blue-100 bg-white p-3 text-right"><p className="font-bold text-slate-900">{item.business_label}</p><p className="mt-1 text-xs text-slate-500">{item.status} · {new Date(item.created_at).toLocaleString("ar-SA")}</p></button>)}</div> : null}
    </section>;
  }

  return <section className="space-y-4 rounded-3xl border border-blue-200 bg-blue-50 p-4 md:p-6" dir="rtl">
    <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between"><div><p className="text-xs font-bold text-blue-700">SUPERMARKET OPERATIONAL CLOSURE</p><h2 className="mt-1 text-xl font-black text-slate-950">{summary.data?.session.businessLabel ?? "جلسة الإقفال"}</h2><p className="mt-1 text-xs text-slate-600">{closureId}</p></div><div className="flex flex-wrap gap-2"><Btn tone="secondary" onClick={() => void refresh()}><RefreshCw className="h-4 w-4" />تحديث</Btn>{owner ? <Btn tone="secondary" onClick={() => navigate("/retail/operations")}>كل الجلسات</Btn> : null}</div></div>

    {owner ? <div className="rounded-2xl border border-blue-100 bg-white p-4"><h3 className="font-black">إضافة فرع / مستودع / مركبة</h3><p className="mt-1 text-xs leading-5 text-slate-500">أدخل رقم الكيان الكنسي إن كان موجوداً. تركه فارغاً ينشئ موقعاً مخططاً فقط ويمنع الإقفال حتى يربط بالكيان الحقيقي.</p><div className="mt-3 grid gap-2 md:grid-cols-4"><select value={siteType} onChange={event => setSiteType(event.target.value as SiteType)} className="min-h-10 rounded-xl border px-3 text-sm"><option value="STORE">متجر</option><option value="WAREHOUSE">مستودع</option><option value="VEHICLE">مركبة</option></select><input value={siteRef} onChange={event => setSiteRef(event.target.value)} placeholder="مرجع مثل STORE-01" className="min-h-10 rounded-xl border px-3 text-sm" /><input value={siteName} onChange={event => setSiteName(event.target.value)} placeholder="الاسم الظاهر" className="min-h-10 rounded-xl border px-3 text-sm" /><input value={canonicalId} onChange={event => setCanonicalId(event.target.value.replace(/\D/g, ""))} placeholder="رقم الكيان الكنسي" className="min-h-10 rounded-xl border px-3 text-sm" /></div><div className="mt-3 flex flex-wrap gap-2"><Btn onClick={() => void addClosureSite()} disabled={busy || !siteRef.trim() || !siteName.trim()}><MapPinned className="h-4 w-4" />إضافة الموقع</Btn><Btn tone="secondary" onClick={async () => { await seedZones.mutateAsync({ closureId }); await refresh(); }} disabled={busy}>توليد مناطق الفرق</Btn><Btn tone="secondary" onClick={async () => { await seedTasks.mutateAsync({ closureId }); await refresh(); }} disabled={busy}><PlayCircle className="h-4 w-4" />توليد المهام</Btn><Btn tone="secondary" onClick={async () => { await setCutoff.mutateAsync({ closureId }); await refresh(); }} disabled={busy}>تثبيت لحظة المقارنة</Btn><Btn tone="secondary" onClick={async () => { await reconcile.mutateAsync({ closureId, freshnessWindowMinutes: 60 }); await refresh(); }} disabled={busy}>تشغيل المطابقة</Btn></div></div> : null}

    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">{summary.data ? Object.entries(summary.data.gates).map(([key, passed]) => <div key={key} className={`rounded-xl border p-3 ${passed ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"}`}><p className="text-xs font-bold text-slate-700">{key}</p><p className={`mt-1 text-sm font-black ${passed ? "text-emerald-700" : "text-amber-800"}`}>{passed ? "PASS" : "WAIT"}</p></div>) : <p className="text-sm text-slate-500">جارٍ قراءة البوابات…</p>}</div>

    <div className="grid gap-3 lg:grid-cols-3"><div className="rounded-2xl border bg-white p-4"><div className="flex items-center gap-2"><TimerReset className="h-5 w-5 text-blue-700" /><h3 className="font-black">زمن الإقفال</h3></div>{eta.isLoading ? <p className="mt-3 text-sm text-slate-500">جارٍ حساب القياس…</p> : eta.data?.state === "MEASURED_ESTIMATE" ? <div className="mt-3"><p className="text-2xl font-black text-blue-800">≈ {eta.data.estimatedMinutes} دقيقة</p><p className="mt-1 text-xs text-slate-500">{eta.data.confidence} · {eta.data.measuredSamples} عينة فعلية · فرق تعمل بالتوازي</p></div> : eta.data?.state === "COMPLETE" ? <p className="mt-3 font-black text-emerald-700">مكتمل</p> : <div className="mt-3"><p className="font-black text-amber-800">INSUFFICIENT_EVIDENCE</p><p className="mt-1 text-xs leading-5 text-slate-500">لا يُعرض زمن مفترض. الفرق التي تحتاج عينات: {(eta.data as any)?.missingTeams?.join("، ") || "—"}</p></div>}</div><div className="rounded-2xl border bg-white p-4"><h3 className="font-black">المهام</h3><p className="mt-3 text-2xl font-black">{summary.data?.counts.tasks ?? 0}</p><p className="text-xs text-slate-500">متحقق: {summary.data?.counts.tasksVerified ?? 0}</p></div><div className="rounded-2xl border bg-white p-4"><h3 className="font-black">الفروقات المفتوحة</h3><p className={`mt-3 text-2xl font-black ${openProblems.length ? "text-red-700" : "text-emerald-700"}`}>{openProblems.length}</p><p className="text-xs text-slate-500">العالية/الحرجة: {summary.data?.counts.highCriticalDiscrepancies ?? 0}</p></div></div>

    <div className="grid gap-3 lg:grid-cols-2"><div className="rounded-2xl border bg-white p-4"><h3 className="font-black">المواقع</h3><div className="mt-3 space-y-2">{(plan.data?.sites ?? []).map((site: any) => <div key={site.site_id} className="rounded-xl border p-3"><div className="flex items-center justify-between gap-2"><div><p className="font-bold">{site.display_name}</p><p className="text-xs text-slate-500">{site.site_type} · canonical={site.canonical_link_status} · {site.status}</p></div>{owner && site.status !== "VERIFIED" ? <Btn tone="secondary" onClick={async () => { try { await verifySite.mutateAsync({ closureId, siteId: site.site_id }); setMessage(""); await refresh(); } catch (error: any) { setMessage(error?.message ?? "أدلة الموقع غير مكتملة"); } }} disabled={busy}><ClipboardCheck className="h-4 w-4" />تحقق الموقع</Btn> : <CheckCircle2 className="h-5 w-5 text-emerald-600" />}</div></div>)}</div></div><div className="rounded-2xl border bg-white p-4"><h3 className="font-black">الفرق والمناطق</h3><div className="mt-3 max-h-72 space-y-2 overflow-auto">{(plan.data?.zones ?? []).map((zone: any) => <div key={zone.zone_id} className="rounded-xl border p-3"><p className="font-bold">{zone.zone_ref} · {zone.zone_type}</p><p className="text-xs text-slate-500">فريق {zone.default_team_key} · رف {zone.shelf_ref ?? "—"} · خانة {zone.position_ref ?? "—"}</p></div>)}</div></div></div>

    <div className="rounded-2xl border bg-white p-4"><h3 className="font-black">طابور مهامي</h3><div className="mt-3 grid gap-2 md:grid-cols-2">{(tasks.data ?? []).map((task: any) => <div key={task.task_id} className="rounded-xl border p-3"><p className="font-bold">{task.team_key} · {task.task_type}</p><p className="mt-1 text-xs text-slate-500">{task.display_name} · {task.zone_ref ?? "على مستوى الموقع"} · {task.status}</p>{task.status !== "VERIFIED" ? <div className="mt-2 flex gap-2"><Btn tone="secondary" onClick={async () => { await setTaskStatus.mutateAsync({ closureId, taskId: task.task_id, status: "IN_PROGRESS" }); await refresh(); }} disabled={busy}>بدأت</Btn><Btn tone="secondary" onClick={async () => { try { await setTaskStatus.mutateAsync({ closureId, taskId: task.task_id, status: "VERIFIED" }); setMessage(""); await refresh(); } catch (error: any) { setMessage(error?.message ?? "يلزم دليل قبل التحقق"); } }} disabled={busy}>تم بدليل</Btn></div> : null}</div>)}</div></div>

    {openProblems.length ? <div className="rounded-2xl border border-red-200 bg-red-50 p-4"><div className="flex items-center gap-2 text-red-900"><AlertTriangle className="h-5 w-5" /><h3 className="font-black">استثناءات تحتاج مراجعة</h3></div><div className="mt-3 space-y-2">{openProblems.map((item: any) => <div key={item.discrepancy_id} className="rounded-xl bg-white p-3"><p className="font-bold text-slate-900">{item.code} · {item.sku_ref}</p><p className="mt-1 text-xs text-slate-500">{item.severity} · {item.status}</p></div>)}</div></div> : null}

    {owner ? <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-slate-950 p-4 text-white"><div><p className="font-black">الإقفال النهائي</p><p className="mt-1 text-xs text-slate-300">لن يعمل إلا بعد نجاح جميع البوابات وإغلاق كل الفروقات.</p></div><Btn onClick={async () => { try { await finalize.mutateAsync({ closureId }); setMessage("تم الإقفال الموثق"); await refresh(); } catch (error: any) { setMessage(error?.message ?? "بوابات الإقفال غير مكتملة"); } }} disabled={busy || !summary.data?.canClose}><CheckCircle2 className="h-4 w-4" />CLOSED_VERIFIED</Btn></div> : null}
    {message ? <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{message}</p> : null}
  </section>;
}
