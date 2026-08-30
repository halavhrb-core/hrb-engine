import { useEffect, useState } from "react";
import { CheckCircle2, CircleDashed, ShieldAlert, ShieldCheck } from "lucide-react";
import { trpc } from "@/lib/trpc";

type RuntimeReadiness = {
  loading: boolean;
  ok: boolean;
  blocked: boolean;
  commit: string | null;
  canonicalHead: string | null;
  databaseOk: boolean;
};

function Gate({ label, ok, waiting = false }: { label: string; ok: boolean; waiting?: boolean }) {
  const cls = waiting ? "border-slate-200 bg-slate-50 text-slate-600" : ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-900";
  return <div className={`rounded-xl border p-3 ${cls}`}><p className="text-xs font-bold">{label}</p><p className="mt-1 text-sm font-black">{waiting ? "WAIT" : ok ? "PASS" : "BLOCK"}</p></div>;
}

function shortSha(value: string | null) {
  return value ? value.slice(0, 12) : "غير مثبت";
}

export default function RetailUnifiedReadinessPanel({ owner, closureId }: { owner: boolean; closureId: string }) {
  const [runtime, setRuntime] = useState<RuntimeReadiness>({
    loading: true,
    ok: false,
    blocked: false,
    commit: null,
    canonicalHead: null,
    databaseOk: false,
  });

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/ready", {
      method: "GET",
      headers: { accept: "application/json" },
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal,
    })
      .then(async response => {
        const body = await response.json().catch(() => null) as any;
        const dependencies = Array.isArray(body?.dependencies) ? body.dependencies : [];
        const databaseOk = dependencies.some((item: any) => item?.name === "database" && item?.state === "ok");
        const canonicalAligned = body?.release?.canonicalAligned === true;
        const assetProven = typeof body?.release?.assetDigest === "string" && body.release.assetDigest.length >= 32;
        const ok = response.ok && body?.ready === true && canonicalAligned && databaseOk && assetProven;
        setRuntime({
          loading: false,
          ok,
          blocked: !ok,
          commit: typeof body?.release?.commit === "string" ? body.release.commit : null,
          canonicalHead: typeof body?.release?.canonicalHead === "string" ? body.release.canonicalHead : null,
          databaseOk,
        });
      })
      .catch(error => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setRuntime({ loading: false, ok: false, blocked: true, commit: null, canonicalHead: null, databaseOk: false });
      });
    return () => controller.abort();
  }, []);

  const summary = trpc.retailOperationalControls.closure.summary.useQuery(
    { closureId },
    { enabled: Boolean(closureId), retry: 1 },
  );
  const alerts = trpc.retailOperationalControls.closureAutomation.visual.ownerAlerts.useQuery(
    { closureId, status: "OPEN" },
    { enabled: owner && Boolean(closureId), retry: 1 },
  );
  const captures = trpc.retailOperationalControls.closureAutomation.visual.captureQueue.useQuery(
    { closureId },
    { enabled: owner && Boolean(closureId), retry: 1 },
  );
  const partnerKeys = trpc.retailOperationalControls.closureAutomation.partnerAccess.listKeys.useQuery(
    undefined,
    { enabled: owner, retry: 1 },
  );

  const sessionStatus = String(summary.data?.session?.status ?? "");
  const closed = sessionStatus === "CLOSED_VERIFIED";
  const closureGates = Boolean(summary.data?.canClose);
  const visualCritical = (alerts.data ?? []).some((item: any) => String(item.severity) === "CRITICAL");
  const visualQueueEmpty = (captures.data ?? []).length === 0;
  const visualReady = owner ? !alerts.isLoading && !captures.isLoading && !alerts.isError && !captures.isError && !visualCritical && visualQueueEmpty : true;
  const partnerSurfaceReady = owner ? !partnerKeys.isLoading && !partnerKeys.isError : true;
  const hasSession = Boolean(closureId);
  const loading = hasSession && summary.isLoading;
  const deploymentReady = !runtime.loading && runtime.ok;
  const readyForClose = hasSession && !loading && !summary.isError && closureGates && visualReady && partnerSurfaceReady && deploymentReady;
  const closedAndRuntimeVerified = closed && visualReady && partnerSurfaceReady && deploymentReady;

  const state = runtime.blocked
    ? { code: "RUNTIME_BLOCKED", label: "غير جاه: النشر أو الخادم غير مثبت", tone: "border-red-200 bg-red-50 text-red-950", icon: ShieldAlert }
    : closedAndRuntimeVerified
      ? { code: "CLOSED_VERIFIED", label: "جاه — مغلق ومتحقق بالأدلة", tone: "border-emerald-300 bg-emerald-950 text-white", icon: CheckCircle2 }
      : readyForClose
        ? { code: "READY_FOR_VERIFIED_CLOSE", label: "جاه للإقفال الموثق", tone: "border-emerald-200 bg-emerald-50 text-emerald-950", icon: ShieldCheck }
        : hasSession
          ? { code: "IN_PROGRESS", label: "جاري استكمال بوابات الجاهزية", tone: "border-amber-200 bg-amber-50 text-amber-950", icon: ShieldAlert }
          : { code: "START_REQUIRED", label: "ابدأ جلسة السوبرماركت", tone: "border-slate-200 bg-white text-slate-950", icon: CircleDashed };
  const Icon = state.icon;

  return <section className={`rounded-3xl border p-5 md:p-6 ${state.tone}`} dir="rtl" data-retail-unified-readiness={state.code}>
    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex items-start gap-3"><Icon className="mt-1 h-7 w-7 shrink-0" /><div><p className="text-xs font-black tracking-wide">HRB SUPERMARKET SOVEREIGN READINESS</p><h2 className="mt-1 text-2xl font-black">{state.label}</h2><p className="mt-2 max-w-3xl text-sm leading-6 opacity-80">شاشة واحدة للنشر والخادم وPostgreSQL، الحالة التشغيلية، الجرد والمطابقة، POS والمحاسبة، الموصلات، التحكم البصري، الفرق، المطورين والإقفال. لا تتحول إلى «جاه» إلا من أدلة فعلية.</p></div></div>
      <span className="self-start rounded-full border border-current/20 px-4 py-2 font-mono text-xs font-black">{state.code}</span>
    </div>

    <div className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
      <Gate label="النشر والخادم" ok={deploymentReady} waiting={runtime.loading} />
      <Gate label="جلسة الإقفال" ok={hasSession && !summary.isError} waiting={!hasSession || loading} />
      <Gate label="بوابات المصادر والمطابقة" ok={closureGates} waiting={!hasSession || loading} />
      <Gate label="التحكم البصري" ok={visualReady} waiting={owner && hasSession && (alerts.isLoading || captures.isLoading)} />
      <Gate label="بوابة الشركات والمطورين" ok={partnerSurfaceReady} waiting={owner && partnerKeys.isLoading} />
      <Gate label="الإقفال الموثق" ok={closedAndRuntimeVerified} waiting={!closedAndRuntimeVerified && !readyForClose} />
    </div>

    {!runtime.loading ? <div className="mt-4 rounded-xl border border-current/10 p-3 text-xs leading-6 opacity-80"><span className="font-black">النسخة المنشورة:</span> {shortSha(runtime.commit)} · <span className="font-black">رأس الفرع الرسمي:</span> {shortSha(runtime.canonicalHead)} · <span className="font-black">PostgreSQL:</span> {runtime.databaseOk ? "PASS" : "BLOCK"}</div> : null}
    {runtime.blocked ? <p className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">تعذر إثبات تطابق النسخة المنشورة مع الرأس الرسمي أو جاهزية PostgreSQL؛ لذلك تمنع الشاشة كلمة «جاه» تلقائياً.</p> : null}
    {summary.isError ? <p className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">تعذر إثبات جاهزية جلسة الإقفال من الخادم؛ لا يتم عرض PASS.</p> : null}
    {owner && (alerts.isError || captures.isError || partnerKeys.isError) ? <p className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">إحدى طبقات الجاهزية لم تُقرأ بنجاح؛ الحالة تبقى Fail-Closed حتى يعود الدليل.</p> : null}
  </section>;
}
