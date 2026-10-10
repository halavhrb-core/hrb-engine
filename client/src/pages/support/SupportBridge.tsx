import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Laptop,
  LifeBuoy,
  Loader2,
  MonitorCog,
  Plus,
  ShieldCheck,
  Wrench,
  XCircle,
} from "lucide-react";
import { SUPPORT_ACTION_POLICY, SUPPORT_CAPABILITIES, type SupportAction, type SupportCapability } from "@shared/support-bridge";
import SupportScreenShare from "@/components/support/SupportScreenShare";
import { trpc } from "@/lib/trpc";

type DataRow = Record<string, any>;

const CAPABILITY_LABELS: Record<SupportCapability, string> = {
  "device:diagnostics": "تشخيص الجهاز والاتصال",
  "screen:view": "مشاهدة الشاشة المؤقتة",
  "app:assist": "إرشاد وتحديث الواجهة",
  "app:execute": "تنفيذ إصلاحات داخل HRB",
  "integration:manage": "إصلاح وربط أو فك الموصلات",
  "feature:request": "تحليل ميزة خاصة للمشترك",
};

const statusTone = (status: string) => status === "ACTIVE" || status === "SUCCEEDED"
  ? "bg-emerald-100 text-emerald-800"
  : status.includes("AWAITING") || status === "QUEUED" || status === "WAITING_CUSTOMER"
    ? "bg-amber-100 text-amber-800"
    : status === "FAILED" || status === "REVOKED" || status === "DENIED"
      ? "bg-red-100 text-red-800"
      : "bg-slate-100 text-slate-700";

function Status({ value }: { value: string }) {
  return <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${statusTone(value)}`}>{value}</span>;
}

function browserContext() {
  return {
    currentRoute: window.location.pathname,
    locale: navigator.language,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    online: navigator.onLine,
    serviceWorker: Boolean(navigator.serviceWorker?.controller),
    screenShare: Boolean(navigator.mediaDevices?.getDisplayMedia),
    userAgentFamily: navigator.userAgent.slice(0, 80),
  };
}

function getInstallationId() {
  const key = "hrb_support_installation_id";
  const existing = localStorage.getItem(key);
  if (existing) return existing;
  const created = crypto.randomUUID();
  localStorage.setItem(key, created);
  return created;
}

function ErrorLine({ message }: { message?: string }) {
  return message ? <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{message}</p> : null;
}

function CustomerSessionApproval({
  session,
  pending,
  onApprove,
  onReject,
}: {
  session: DataRow;
  pending: boolean;
  onApprove: (capabilities: SupportCapability[]) => void;
  onReject: () => void;
}) {
  const requested = (session.requested_capabilities ?? []) as SupportCapability[];
  const [approved, setApproved] = useState<SupportCapability[]>(requested);
  const toggle = (capability: SupportCapability) => setApproved(current => current.includes(capability)
    ? current.filter(value => value !== capability)
    : [...current, capability]);

  return (
    <section className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-5">
      <h2 className="flex items-center gap-2 font-bold text-amber-950"><AlertTriangle className="h-5 w-5" />طلب صلاحية من دعم HRB</h2>
      <p className="mt-2 text-sm text-amber-900">حدد المطلوب فقط. المدة 30 دقيقة ويمكنك الإيقاف فورًا:</p>
      <div className="mt-3 grid gap-2 md:grid-cols-2">{requested.map(capability => <label key={capability} className="flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-xs font-semibold"><input type="checkbox" checked={approved.includes(capability)} onChange={() => toggle(capability)} />{CAPABILITY_LABELS[capability]}</label>)}</div>
      <div className="mt-4 flex gap-2">
        <button type="button" disabled={!approved.length || pending} onClick={() => onApprove(approved)} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">موافقة على المحدد</button>
        <button type="button" disabled={pending} onClick={onReject} className="rounded-xl border border-red-300 bg-white px-4 py-2 text-sm font-bold text-red-700">رفض</button>
      </div>
    </section>
  );
}

function CustomerSupport({ currentUserId }: { currentUserId: number }) {
  const utils = trpc.useUtils();
  const workspaceQ = trpc.supportBridge.myWorkspace.useQuery(undefined, { refetchInterval: 5_000, retry: false });
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [searchParams] = useSearchParams();
  const cameraRequest = searchParams.get("topic") === "cameras";
  const warehouseRequest = cameraRequest && searchParams.get("source") === "warehouse";
  const [title, setTitle] = useState(() => cameraRequest
    ? warehouseRequest ? "دعم كاميرات المستودع والتسجيلات" : "دعم كاميرات المؤسسة والتسجيلات"
    : "");
  const [description, setDescription] = useState(() => cameraRequest
    ? "أطلب دعم ربط البث الحي داخل HRB وإدارة التسجيل والحفظ والرجوع للتسجيلات. التفاصيل والعطل أو الخدمة المطلوبة: "
    : "");
  const [caseType, setCaseType] = useState<"INCIDENT" | "USAGE" | "INTEGRATION" | "FEATURE_REQUEST">(
    () => cameraRequest ? "INTEGRATION" : "INCIDENT"
  );
  const enrollmentStarted = useRef(false);

  const register = trpc.supportBridge.registerDevice.useMutation({
    onSuccess: async data => {
      setDeviceId(String(data.device_id));
      await utils.supportBridge.myWorkspace.invalidate();
    },
  });
  const createCase = trpc.supportBridge.createCase.useMutation({
    onSuccess: async () => {
      setTitle("");
      setDescription("");
      await utils.supportBridge.myWorkspace.invalidate();
    },
  });
  const approveSession = trpc.supportBridge.approveSession.useMutation({ onSuccess: () => utils.supportBridge.myWorkspace.invalidate() });
  const revokeSession = trpc.supportBridge.revokeSession.useMutation({ onSuccess: () => utils.supportBridge.myWorkspace.invalidate() });
  const approveAction = trpc.supportBridge.approveAction.useMutation({ onSuccess: () => utils.supportBridge.myWorkspace.invalidate() });
  const reportAction = trpc.supportBridge.reportActionResult.useMutation({ onSuccess: () => utils.supportBridge.myWorkspace.invalidate() });

  const executeBrowserAction = async (action: DataRow) => {
    const type = String(action.action_type) as SupportAction;
    const facts: string[] = [];
    let success = true;
    let code = "OK";
    try {
      if (type === "COLLECT_DIAGNOSTICS") {
        const context = browserContext();
        facts.push(`online=${context.online}`, `route=${context.currentRoute}`, `viewport=${context.viewport}`, `screenShare=${context.screenShare}`);
      } else if (type === "CHECK_CONNECTIVITY") {
        const started = performance.now();
        const response = await fetch("/api/trpc/system.health?input=%7B%7D", { credentials: "same-origin", cache: "no-store" });
        facts.push(`http=${response.status}`, `latencyMs=${Math.round(performance.now() - started)}`, `online=${navigator.onLine}`);
        success = response.ok;
        code = response.ok ? "HRB_REACHABLE" : "HRB_HTTP_FAILURE";
      } else if (type === "CLEAR_APPLICATION_CACHE") {
        const keys = "caches" in window ? await caches.keys() : [];
        const hrbKeys = keys.filter(key => /hrb/i.test(key));
        await Promise.all(hrbKeys.map(key => caches.delete(key)));
        facts.push(`deletedHrbCaches=${hrbKeys.length}`);
      } else if (type === "REFRESH_APPLICATION" || type === "RELOAD_CONFIGURATION") {
        facts.push("reloadScheduled=true");
      } else {
        success = false;
        code = "NOT_BROWSER_EXECUTABLE";
      }
    } catch {
      success = false;
      code = "BROWSER_ACTION_FAILED";
    }
    await reportAction.mutateAsync({
      actionId: String(action.action_id),
      success,
      result: { code, message: success ? "اكتمل التنفيذ داخل جلسة المشترك" : "لم يكتمل التنفيذ", facts, measurements: {} },
    });
    if (success && (type === "REFRESH_APPLICATION" || type === "RELOAD_CONFIGURATION")) window.setTimeout(() => window.location.reload(), 400);
  };

  const claimAction = trpc.supportBridge.claimBrowserAction.useMutation({
    onSuccess: data => { if (data.action) void executeBrowserAction(data.action as DataRow); },
  });

  useEffect(() => {
    if (enrollmentStarted.current) return;
    enrollmentStarted.current = true;
    const context = browserContext();
    register.mutate({
      installationId: getInstallationId(),
      displayName: `متصفح HRB · ${context.viewport}`,
      deviceClass: "BROWSER",
      platform: navigator.platform?.slice(0, 80),
      browser: context.userAgentFamily,
      agentVersion: "web-1",
      capabilities: ["device:diagnostics", "screen:view", "app:assist", "app:execute"],
      context,
    });
  }, []);

  useEffect(() => {
    if (deviceId || !workspaceQ.data) return;
    const first = (workspaceQ.data.devices as DataRow[])[0];
    if (first?.device_id) setDeviceId(String(first.device_id));
  }, [deviceId, workspaceQ.data]);

  useEffect(() => {
    if (!deviceId) return;
    const timer = window.setInterval(() => {
      if (!claimAction.isPending && !reportAction.isPending) claimAction.mutate({ deviceId });
    }, 4_000);
    return () => window.clearInterval(timer);
  }, [deviceId, claimAction.isPending, reportAction.isPending]);

  const workspace = workspaceQ.data;
  const cases = (workspace?.cases ?? []) as DataRow[];
  const sessions = (workspace?.sessions ?? []) as DataRow[];
  const actions = (workspace?.actions ?? []) as DataRow[];
  const activeScreenSessions = sessions.filter(session => session.status === "ACTIVE" && (session.approved_capabilities ?? []).includes("screen:view"));

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4"><Laptop className="h-5 w-5 text-blue-600" /><p className="mt-2 text-sm text-slate-500">الجهاز</p><p className="font-bold">{deviceId ? "معروف ومرتبط بالمؤسسة" : "جارٍ التعرف…"}</p></div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4"><ShieldCheck className="h-5 w-5 text-emerald-600" /><p className="mt-2 text-sm text-slate-500">التحكم</p><p className="font-bold">لا تنفيذ دون موافقتك</p></div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4"><MonitorCog className="h-5 w-5 text-indigo-600" /><p className="mt-2 text-sm text-slate-500">الشاشة</p><p className="font-bold">بث مؤقت بلا تسجيل</p></div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="flex items-center gap-2 text-lg font-bold"><Plus className="h-5 w-5 text-blue-600" />طلب دعم أو ميزة خاصة</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <select value={caseType} onChange={event => setCaseType(event.target.value as typeof caseType)} className="rounded-xl border border-slate-300 px-3 py-2 text-sm">
            <option value="INCIDENT">مشكلة فنية</option><option value="USAGE">مساعدة في الاستخدام</option><option value="INTEGRATION">ربط أو فك موصل</option><option value="FEATURE_REQUEST">ميزة خاصة للمشترك</option>
          </select>
          <input value={title} onChange={event => setTitle(event.target.value)} placeholder="الهدف أو المشكلة باختصار" className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          <textarea value={description} onChange={event => setDescription(event.target.value)} placeholder="اكتب ما ظهر أمامك وما كنت تريد الوصول إليه" className="min-h-24 rounded-xl border border-slate-300 px-3 py-2 text-sm md:col-span-2" />
        </div>
        <ErrorLine message={createCase.error?.message ?? register.error?.message} />
        <button type="button" disabled={!deviceId || title.trim().length < 4 || description.trim().length < 8 || createCase.isPending} onClick={() => createCase.mutate({ deviceId: deviceId ?? undefined, caseType, severity: "NORMAL", title, description })} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
          {createCase.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <LifeBuoy className="h-4 w-4" />} فتح الطلب
        </button>
      </section>

      {sessions.filter(session => session.status === "AWAITING_CUSTOMER_APPROVAL").map(session => (
        <CustomerSessionApproval
          key={session.session_id}
          session={session}
          pending={approveSession.isPending || revokeSession.isPending}
          onApprove={approvedCapabilities => approveSession.mutate({ sessionId: session.session_id, approvedCapabilities, durationMinutes: 30 })}
          onReject={() => revokeSession.mutate({ sessionId: session.session_id })}
        />
      ))}

      {actions.filter(action => action.status === "AWAITING_CUSTOMER_APPROVAL").map(action => {
        const policy = SUPPORT_ACTION_POLICY[action.action_type as SupportAction];
        return <section key={action.action_id} className="rounded-2xl border border-amber-300 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">أمر إصلاح ينتظر موافقتك: {policy?.labelAr ?? action.action_type}</h3><Status value={action.risk_level} /></div>
          <p className="mt-2 text-sm text-slate-600">لن يبدأ الأمر قبل موافقتك، ويمكنك رفضه دون إغلاق طلب الدعم.</p>
          <div className="mt-3 flex gap-2"><button onClick={() => approveAction.mutate({ actionId: action.action_id, approve: true })} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white">تنفيذ</button><button onClick={() => approveAction.mutate({ actionId: action.action_id, approve: false })} className="rounded-xl border px-4 py-2 text-sm">رفض</button></div>
        </section>;
      })}

      {activeScreenSessions.map(session => <div key={session.session_id}><SupportScreenShare sessionId={session.session_id} actor="CUSTOMER" currentUserId={currentUserId} /><button type="button" onClick={() => revokeSession.mutate({ sessionId: session.session_id })} className="mt-2 text-sm font-semibold text-red-700">إنهاء الجلسة وسحب كل الصلاحيات</button></div>)}

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="font-bold">طلباتك</h2>
        <div className="mt-3 space-y-2">{cases.length ? cases.map(item => <div key={item.case_id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 p-3"><div><p className="font-semibold">{item.title}</p><p className="text-xs text-slate-500">{item.case_type} · {new Date(item.created_at).toLocaleString("ar-SA")}</p></div><Status value={item.status} /></div>) : <p className="text-sm text-slate-500">لا توجد طلبات بعد.</p>}</div>
      </section>
    </div>
  );
}

function SupportOperator({ currentUserId }: { currentUserId: number }) {
  const utils = trpc.useUtils();
  const queueQ = trpc.supportBridge.supportQueue.useQuery(undefined, { refetchInterval: 5_000, retry: false });
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [capabilities, setCapabilities] = useState<SupportCapability[]>(["device:diagnostics", "screen:view", "app:assist"]);
  const workspaceQ = trpc.supportBridge.supportCaseWorkspace.useQuery({ caseId: selectedCaseId ?? crypto.randomUUID() }, { enabled: Boolean(selectedCaseId), refetchInterval: 3_000, retry: false });
  const requestSession = trpc.supportBridge.requestSession.useMutation({ onSuccess: () => { void workspaceQ.refetch(); void queueQ.refetch(); } });
  const requestAction = trpc.supportBridge.requestAction.useMutation({ onSuccess: () => workspaceQ.refetch() });
  const evidenceQ = trpc.supportBridge.caseEvidence.useQuery({ caseId: selectedCaseId ?? crypto.randomUUID() }, { enabled: Boolean(selectedCaseId), retry: false });

  const cases = (queueQ.data?.cases ?? []) as DataRow[];
  const selected = workspaceQ.data?.case as DataRow | undefined;
  const sessions = (workspaceQ.data?.sessions ?? []) as DataRow[];
  const actions = (workspaceQ.data?.actions ?? []) as DataRow[];
  const active = sessions.find(session => session.status === "ACTIVE") as DataRow | undefined;

  const toggleCapability = (capability: SupportCapability) => setCapabilities(current => current.includes(capability) ? current.filter(value => value !== capability) : [...current, capability]);
  const request = (action: SupportAction) => {
    if (!active) return;
    const integrationId = action.includes("INTEGRATION") ? window.prompt("معرّف الموصل المطلوب")?.trim() : undefined;
    if (action.includes("INTEGRATION") && !integrationId) return;
    requestAction.mutate({ sessionId: active.session_id, action, parameters: integrationId ? { integrationId, reason: "طلب إصلاح من حالة الدعم" } : {}, idempotencyKey: `${active.session_id}:${action}:${Date.now()}` });
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[340px_1fr]">
      <aside className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between"><h2 className="font-bold">طابور المشتركين</h2><span className="text-sm text-slate-500">{cases.length}</span></div>
        <ErrorLine message={queueQ.error?.message} />
        <div className="mt-3 max-h-[72vh] space-y-2 overflow-auto">{cases.map(item => <button key={item.case_id} onClick={() => setSelectedCaseId(item.case_id)} className={`w-full rounded-xl border p-3 text-right ${selectedCaseId === item.case_id ? "border-blue-500 bg-blue-50" : "border-slate-200"}`}><div className="flex items-center justify-between gap-2"><p className="font-semibold">{item.title}</p><Status value={item.severity} /></div><p className="mt-1 text-xs text-slate-500">{item.tenant_name} · {item.device_name ?? "دون جهاز"}</p></button>)}</div>
      </aside>

      <main className="space-y-5">
        {!selected ? <div className="flex min-h-72 items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white text-slate-500">اختر طلبًا لبدء التشخيص</div> : <>
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm text-slate-500">{selected.tenant_name}</p><h2 className="text-xl font-bold">{selected.title}</h2><p className="mt-2 text-sm leading-6 text-slate-600">{selected.description}</p></div><Status value={selected.status} /></div>
            <div className="mt-4 grid gap-3 text-sm md:grid-cols-3"><div className="rounded-xl bg-slate-50 p-3">الجهاز: <b>{selected.device_name ?? "غير مربوط"}</b></div><div className="rounded-xl bg-slate-50 p-3">النظام: <b>{selected.platform ?? "غير معروف"}</b></div><div className="rounded-xl bg-slate-50 p-3">آخر ظهور: <b>{selected.last_seen_at ? new Date(selected.last_seen_at).toLocaleString("ar-SA") : "لا يوجد"}</b></div></div>
          </section>

          {!active ? <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="font-bold">اطلب جلسة محددة الصلاحيات</h3>
            <div className="mt-3 grid gap-2 md:grid-cols-2">{SUPPORT_CAPABILITIES.map(capability => <label key={capability} className="flex items-center gap-2 rounded-xl border p-3 text-sm"><input type="checkbox" checked={capabilities.includes(capability)} onChange={() => toggleCapability(capability)} />{CAPABILITY_LABELS[capability]}</label>)}</div>
            <ErrorLine message={requestSession.error?.message} />
            <button disabled={!selected.device_id || !capabilities.length || requestSession.isPending} onClick={() => requestSession.mutate({ caseId: selected.case_id, deviceId: selected.device_id, mode: capabilities.includes("app:execute") ? "CONTROL" : capabilities.includes("app:assist") ? "ASSIST" : "OBSERVE", capabilities })} className="mt-3 rounded-xl bg-blue-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">إرسال الموافقة للمشترك</button>
          </section> : <>
            {(active.approved_capabilities ?? []).includes("screen:view") ? <SupportScreenShare sessionId={active.session_id} actor="SUPPORT" currentUserId={currentUserId} /> : null}
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <h3 className="flex items-center gap-2 font-bold"><Wrench className="h-5 w-5 text-blue-600" />إجراءات الإصلاح المتاحة داخل الموافقة</h3>
              <div className="mt-3 grid gap-2 md:grid-cols-2">{(Object.keys(SUPPORT_ACTION_POLICY) as SupportAction[]).map(action => {
                const policy = SUPPORT_ACTION_POLICY[action];
                const allowed = policy.supported && (active.approved_capabilities ?? []).includes(policy.capability);
                return <button key={action} disabled={!allowed || requestAction.isPending} onClick={() => request(action)} className="flex items-center justify-between rounded-xl border border-slate-200 p-3 text-right disabled:cursor-not-allowed disabled:opacity-40"><span><b className="block text-sm">{policy.labelAr}</b><small className="text-slate-500">{policy.capability}</small></span><Status value={policy.risk} /></button>;
              })}</div>
              <ErrorLine message={requestAction.error?.message} />
            </section>
          </>}

          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h3 className="font-bold">التشخيص المبني على دليل</h3>
            <div className="mt-3 grid gap-3 md:grid-cols-2"><div><p className="text-xs font-bold text-emerald-700">حقائق مثبتة</p>{((evidenceQ.data?.facts ?? []) as string[]).map(fact => <p key={fact} className="mt-1 text-sm">✓ {fact}</p>)}</div><div><p className="text-xs font-bold text-amber-700">معلومات ناقصة</p>{((evidenceQ.data?.unknowns ?? []) as string[]).map(item => <p key={item} className="mt-1 text-sm">• {item}</p>)}</div></div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5"><h3 className="font-bold">سجل الأوامر</h3><div className="mt-3 space-y-2">{actions.map(action => <div key={action.action_id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 p-3"><div><p className="text-sm font-semibold">{SUPPORT_ACTION_POLICY[action.action_type as SupportAction]?.labelAr ?? action.action_type}</p><p className="text-xs text-slate-500">{action.result?.message ?? "لم ترد نتيجة من الجهاز بعد"}</p></div><Status value={action.status} /></div>)}</div></section>
        </>}
      </main>
    </div>
  );
}

export default function SupportBridge() {
  const sessionQ = trpc.auth.me.useQuery(undefined, { retry: false });
  const policyQ = trpc.supportBridge.policy.useQuery(undefined, { retry: false });
  const userId = Number(sessionQ.data?.id ?? 0);

  if (sessionQ.isLoading || policyQ.isLoading) return <div className="flex h-64 items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-blue-600" /></div>;
  if (policyQ.isError || !policyQ.data || !userId) return <div className="mx-auto mt-12 max-w-xl rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-red-800"><XCircle className="mx-auto h-8 w-8" /><p className="mt-2 font-bold">تعذر فتح موصل الدعم</p><p className="mt-1 text-sm">{policyQ.error?.message ?? "الجلسة غير صالحة"}</p></div>;

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6" dir="rtl">
      <div className="mx-auto max-w-7xl space-y-5">
        <header className="rounded-3xl bg-gradient-to-l from-slate-950 via-blue-950 to-blue-700 p-6 text-white shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-sm text-blue-200">HRB Support Bridge</p><h1 className="mt-1 text-2xl font-black">الموصل المباشر بين المشترك وفريق دعم المنصة</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-blue-100">تشخيص الجهاز والاستخدام، مشاهدة شاشة بإذن مؤقت، تنفيذ إصلاحات معتمدة، وطلبات ميزات خاصة — كل خطوة مربوطة بالمؤسسة ومسجلة ويمكن إيقافها فورًا.</p></div><div className="rounded-2xl bg-white/10 p-4 text-center"><Clock3 className="mx-auto h-6 w-6" /><p className="mt-1 text-xs">لا موافقة دائمة</p></div></div>
        </header>
        {policyQ.data.actor === "SUPPORT" ? <SupportOperator currentUserId={userId} /> : <CustomerSupport currentUserId={userId} />}
      </div>
    </div>
  );
}
