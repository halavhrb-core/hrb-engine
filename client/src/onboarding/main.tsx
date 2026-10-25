import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink } from "@trpc/client";
import superjson from "superjson";
import LoginPage from "../pages/LoginPage";
import { trpc } from "./trpc";
import { CameraScan } from "./CameraScan";
import {
  discardScanDraft,
  identifierLimit,
  LABEL_COLORS,
  loadScanDraft,
  reconcileScanDraftReceipt,
  saveScanDraftWithReadback,
  scanDraftKey,
  updateScanDraft,
  type IdentifierType,
  type LabelColor,
  type ReceiptReadbackState,
  type ScanDraft,
} from "./scanDraft";
import "./style.css";

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
let refreshInFlight: Promise<boolean> | null = null;
const fetchWithSessionRefresh: typeof fetch = async (input, init) => {
  const requestInit = { ...init, credentials: "same-origin" as RequestCredentials };
  const response = await fetch(input, requestInit);
  const requestUrl = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  if (response.status !== 401 || requestUrl.includes("/api/auth/refresh")) return response;
  refreshInFlight ??= fetch("/api/auth/refresh", {
    method: "POST", credentials: "same-origin",
    headers: { "content-type": "application/json" }, body: "{}",
  }).then(result => result.ok).catch(() => false).finally(() => { refreshInFlight = null; });
  return await refreshInFlight ? fetch(input, requestInit) : response;
};
const client = trpc.createClient({
  links: [httpBatchLink({ url: "/api/trpc", transformer: superjson, fetch: fetchWithSessionRefresh })],
});
const colorLabels: Record<LabelColor, string> = { DARK_PINK: "وردي غامق", BLUE: "أزرق", YELLOW: "أصفر" };
type BrowserSessionSummary = {
  sessionId: number; current: boolean;
  device: "IPHONE_IPAD" | "ANDROID" | "WINDOWS" | "MAC" | "LINUX" | "UNKNOWN";
  browser: "EDGE" | "CHROME" | "FIREFOX" | "SAFARI" | "UNKNOWN";
  createdAt: string; expiresAt: string;
};
type JourneyPageCode = "ONBOARDING_HOME" | "CAMERA_SCAN" | "SCAN_DRAFT" | "BUSINESS_IDENTITY" |
  "OWNER_REVIEW" | "SESSION_SECURITY" | "STATUS_REVIEW";
type JourneyVisitSummary = {
  visitId: string; pageCode: JourneyPageCode;
  state: "STARTED" | "HEARTBEAT" | "BLOCKED" | "RESUMED" | "STOPPED" | "COMPLETED";
  startedAt: string; lastEventAt: string;
  durationMs: number | null; blockedDurationMs: number | null;
  blockCount: number; resumeCount: number; reasonCodes: string[];
};
const journeySectionIds: Partial<Record<JourneyPageCode, string>> = {
  SCAN_DRAFT: "onboarding-scan-draft", BUSINESS_IDENTITY: "onboarding-business-identity",
  OWNER_REVIEW: "onboarding-owner-review", SESSION_SECURITY: "onboarding-session-security",
  STATUS_REVIEW: "onboarding-status-review",
};
const journeyPageLabels: Record<JourneyPageCode, string> = {
  ONBOARDING_HOME: "بداية الإعداد", CAMERA_SCAN: "الكاميرا والمسح",
  SCAN_DRAFT: "مسودة العنصر", BUSINESS_IDENTITY: "هوية المؤسسة",
  OWNER_REVIEW: "مراجعة المالك", SESSION_SECURITY: "جلسات الأجهزة", STATUS_REVIEW: "حالة التجهيز",
};
function completeJourneySection(pageCode: JourneyPageCode) {
  document.dispatchEvent(new CustomEvent("hrb:onboarding-section-completed", { detail: { pageCode } }));
}
const deviceLabels: Record<BrowserSessionSummary["device"], string> = {
  IPHONE_IPAD: "آيفون أو آيباد", ANDROID: "أندرويد", WINDOWS: "ويندوز",
  MAC: "ماك", LINUX: "لينكس", UNKNOWN: "جهاز غير معروف",
};
const browserLabels: Record<BrowserSessionSummary["browser"], string> = {
  EDGE: "إيدج", CHROME: "كروم", FIREFOX: "فايرفوكس", SAFARI: "سفاري", UNKNOWN: "متصفح غير معروف",
};
const EMPTY_REQUEST_ID = "00000000-0000-4000-8000-000000000000";

function Setup() {
  const session = trpc.auth.me.useQuery();
  const activeSession = session.data;
  const journey = trpc.businessOnboarding.journey.useQuery(undefined, { enabled: Boolean(activeSession) });
  const submit = trpc.businessOnboarding.submitBusinessIdentity.useMutation();
  const prefill = trpc.businessOnboarding.requestBusinessPrefill.useMutation();
  const reviewQueue = trpc.businessOnboarding.listPrefillReviewQueue.useQuery(undefined, { enabled: Boolean(activeSession) });
  const reviewPrefill = trpc.businessOnboarding.reviewPrefillItemDraft.useMutation();
  const createInventoryItem = trpc.inventory.createItemFromApprovedPrefill.useMutation();
  const logout = trpc.auth.logout.useMutation();
  const [legalName, setLegalName] = useState("");
  const [registration, setRegistration] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [identifierType, setIdentifierType] = useState<IdentifierType>("QR");
  const [itemName, setItemName] = useState("");
  const [labelColor, setLabelColor] = useState<LabelColor>("DARK_PINK");
  const [draft, setDraft] = useState<ScanDraft | null>(null);
  const [receiptReadback, setReceiptReadback] = useState<ReceiptReadbackState | "PENDING" | "ERROR">("NO_RECEIPT");
  const [notice, setNotice] = useState("");
  const [logoutAllPending, setLogoutAllPending] = useState(false);
  const [browserSessions, setBrowserSessions] = useState<BrowserSessionSummary[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionRevoking, setSessionRevoking] = useState<number | null>(null);
  const [journeyVisits, setJourneyVisits] = useState<JourneyVisitSummary[]>([]);
  const [journeyVisitsLoading, setJourneyVisitsLoading] = useState(false);
  const [journeyVisitsTruncated, setJourneyVisitsTruncated] = useState(false);
  const [reviewReasons, setReviewReasons] = useState<Record<string, string>>({});
  const [itemSkus, setItemSkus] = useState<Record<string, string>>({});
  const exactReceipt = trpc.businessOnboarding.getPrefillReceipt.useQuery(
    { requestId: draft?.confirmation?.requestId ?? EMPTY_REQUEST_ID },
    { enabled: Boolean(activeSession && draft?.confirmation), retry: false },
  );

  const loadBrowserSessions = async (markCompleted = false) => {
    if (!activeSession) return;
    setSessionsLoading(true);
    try {
      const response = await fetchWithSessionRefresh("/api/auth/sessions", {
        credentials: "same-origin",
      });
      if (!response.ok) throw new Error("SESSION_LIST_FAILED");
      const payload = await response.json() as { sessions?: BrowserSessionSummary[] };
      setBrowserSessions(Array.isArray(payload.sessions) ? payload.sessions : []);
      if (markCompleted) completeJourneySection("SESSION_SECURITY");
    } catch {
      setNotice("تعذر استرجاع جلسات أجهزتك؛ لم تُعرض بيانات قديمة كأنها حديثة.");
      setBrowserSessions([]);
    } finally {
      setSessionsLoading(false);
    }
  };

  const loadJourneyVisits = async () => {
    if (!activeSession) return;
    setJourneyVisitsLoading(true);
    try {
      const response = await fetchWithSessionRefresh("/api/onboarding/journey-events", {
        credentials: "same-origin",
      });
      if (!response.ok) throw new Error("JOURNEY_READBACK_FAILED");
      const payload = await response.json() as { visits?: JourneyVisitSummary[]; truncated?: boolean };
      setJourneyVisits(Array.isArray(payload.visits) ? payload.visits : []);
      setJourneyVisitsTruncated(payload.truncated === true);
    } catch {
      setJourneyVisits([]); setJourneyVisitsTruncated(false);
      setNotice("تعذر استرجاع سجل الاستئناف؛ لم تُعرض بيانات قديمة كأنها حديثة.");
    } finally {
      setJourneyVisitsLoading(false);
    }
  };

  useEffect(() => {
    if (activeSession) { void loadBrowserSessions(); void loadJourneyVisits(); }
  }, [activeSession?.tenantId, activeSession?.email]);

  useEffect(() => {
    if (!activeSession) return;
    const refresh = () => { void loadJourneyVisits(); };
    document.addEventListener("hrb:onboarding-journey-recorded", refresh);
    return () => document.removeEventListener("hrb:onboarding-journey-recorded", refresh);
  }, [activeSession?.tenantId, activeSession?.email]);

  useEffect(() => {
    if (!activeSession) return;
    const saved = loadScanDraft(window.localStorage, activeSession.tenantId, activeSession.email);
    if (!saved) return;
    setDraft(saved); setIdentifier(saved.identifier); setIdentifierType(saved.identifierType);
    setItemName(saved.itemName); setLabelColor(saved.labelColor);
    setReceiptReadback(saved.confirmation ? "PENDING" : "NO_RECEIPT");
    setNotice(saved.confirmation
      ? `استؤنفت مسودة بإيصال محلي للطلب ${saved.confirmation.requestId}. جارٍ مطابقته مع الخادم.`
      : "استؤنفت مسودة العنصر المحلية. راجعها قبل التأكيد الخادمي.");
  }, [activeSession?.tenantId, activeSession?.email]);

  useEffect(() => {
    if (!draft?.confirmation) {
      setReceiptReadback(current => current === "CONFLICT" ? current : "NO_RECEIPT");
      return;
    }
    if (exactReceipt.isLoading || exactReceipt.isFetching) { setReceiptReadback("PENDING"); return; }
    if (exactReceipt.isError) { setReceiptReadback("ERROR"); return; }
    const result = reconcileScanDraftReceipt(draft, exactReceipt.data ? [exactReceipt.data] : []);
    setReceiptReadback(result.state);
    if (result.draft !== draft) {
      const restored = saveScanDraftWithReadback(window.localStorage, result.draft);
      setDraft(restored);
    }
    if (result.state === "MATCHED") setNotice(`طابق الخادم إيصال الطلب ${draft.confirmation.requestId} وحالته الحالية.`);
    if (result.state === "MISSING") setNotice("لم يجد الخادم هذا الإيصال بالمعرف الدقيق داخل المؤسسة؛ بقي غير متحقق ولم يُنشأ طلب بديل.");
    if (result.state === "CONFLICT") setNotice("اختلف تعريف الإيصال المحلي عن سجل الخادم؛ أُلغي التأكيد المحلي ويلزم حفظ ومراجعة صريحة.");
  }, [exactReceipt.data, exactReceipt.isLoading, exactReceipt.isFetching, exactReceipt.isError,
    draft?.confirmation?.requestId, draft?.confirmation?.status,
    draft?.confirmation?.resultReference, draft?.confirmation?.verifiedAt]);

  useEffect(() => {
    if (!activeSession) return;
    const key = scanDraftKey(activeSession.tenantId, activeSession.email);
    const synchronize = (event: StorageEvent) => {
      if (event.storageArea !== window.localStorage || event.key !== key) return;
      const saved = loadScanDraft(window.localStorage, activeSession.tenantId, activeSession.email);
      if (!saved) {
        setDraft(null);
        setNotice("حُذفت المسودة من تبويب آخر لنفس المستخدم والمؤسسة.");
        return;
      }
      setDraft(saved); setIdentifier(saved.identifier); setIdentifierType(saved.identifierType);
      setItemName(saved.itemName); setLabelColor(saved.labelColor);
      setNotice(`تحدثت المعاينة من حفظ آخر للمسودة المحلية، الإصدار ${saved.revision}.`);
    };
    window.addEventListener("storage", synchronize);
    return () => window.removeEventListener("storage", synchronize);
  }, [activeSession?.tenantId, activeSession?.email]);

  if (session.isLoading) return <main className="setup"><p role="status">جارٍ التحقق من الجلسة…</p></main>;
  if (session.isError) return <main className="setup"><h1>تعذر التحقق من الجلسة</h1><button onClick={() => void session.refetch()}>إعادة المحاولة</button></main>;
  if (!activeSession) return <LoginPage/>;

  const identity = journey.data?.identity as { legal_name?: string; tenant_name?: string; verification_status?: string } | undefined;
  const currentItemName = itemName.trim();
  const currentIdentifier = identifier.trim();
  const draftMatchesCurrent = Boolean(draft &&
    draft.identifierType === identifierType && draft.identifier === currentIdentifier &&
    draft.itemName === currentItemName && draft.labelColor === labelColor);

  const saveIdentity = async () => {
    setNotice("");
    try {
      const result = await submit.mutateAsync({ legalName: legalName.trim() || identity?.legal_name || identity?.tenant_name || "", commercialRegistration: registration.trim() || undefined });
      setRegistration(""); await journey.refetch();
      completeJourneySection("BUSINESS_IDENTITY");
      setNotice(result.verificationStatus === "PENDING" ? "حُفظت هوية المؤسسة للمراجعة. لم تُعتمد الهوية أو تُفتح بيانات التشغيل." : "حُفظ الطلب؛ راجع حالة المراجعة.");
    } catch { setNotice("تعذر حفظ هوية المؤسسة. تحقق من البيانات والاتصال ثم أعد المحاولة."); }
  };

  const saveLocalDraft = () => {
    setNotice("");
    try {
      const saved = updateScanDraft(draft, {
        tenantId: activeSession.tenantId, ownerKey: activeSession.email, identifierType,
        identifier: currentIdentifier, itemName: currentItemName, labelColor,
      });
      const restored = saveScanDraftWithReadback(window.localStorage, saved); setDraft(restored);
      setReceiptReadback(restored.confirmation ? "PENDING" : "NO_RECEIPT");
      setNotice(`حُفظت المسودة محليًا وقُرئت راجعًا بنجاح، الإصدار ${restored.revision}. لم يُنشأ صنف أو حركة مخزون.`);
    } catch { setNotice("أكمل اسم العنصر والرمز ضمن الحدود المسموحة قبل حفظ المسودة."); }
  };

  const saveScan = async () => {
    if (!draft || !draftMatchesCurrent || prefill.isPending) return;
    try {
      const result = await prefill.mutateAsync({
        identifierType, identifier: currentIdentifier,
        itemDraft: { displayName: currentItemName, labelColor },
      });
      if (!result.serverConfirmed || !result.itemDraft ||
          result.itemDraft.displayName !== currentItemName || result.itemDraft.labelColor !== labelColor) {
        throw new Error("SERVER_CONFIRMATION_MISMATCH");
      }
      const confirmed: ScanDraft = {
        ...draft, revision: draft.revision + 1, updatedAt: new Date().toISOString(),
        confirmation: { requestId: result.requestId, status: result.status, confirmedAt: new Date().toISOString() },
      };
      const restored = saveScanDraftWithReadback(window.localStorage, confirmed); setDraft(restored);
      setReceiptReadback("PENDING");
      await reviewQueue.refetch();
      completeJourneySection("SCAN_DRAFT");
      setNotice(`أكد الخادم الطلب ${result.requestId}${result.reused ? " دون إنشاء أثر مكرر" : ""}. حُفظ تعريف العنصر ولون الملصق في سجل التدقيق، ولم يُنشأ صنف تشغيلي بعد.`);
    } catch { setNotice("تعذر تأكيد المسودة أو اختلفت عن طلب سابق للرمز نفسه. لم يُنشأ طلب بديل تلقائيًا."); }
  };

  const decideItemDraft = async (requestId: string, decision: "APPROVE" | "REJECT") => {
    setNotice("");
    try {
      const reason = reviewReasons[requestId]?.trim();
      const result = await reviewPrefill.mutateAsync({
        requestId, decision, ...(decision === "REJECT" && reason ? { reason } : {}),
      });
      await reviewQueue.refetch();
      if (draft?.confirmation?.requestId === requestId) await exactReceipt.refetch();
      completeJourneySection("OWNER_REVIEW");
      setNotice(`سُجل قرار المالك للطلب ${result.requestId}${result.reused ? " دون أثر مكرر" : ""}. لم يُنشأ صنف أو حركة مخزون أو قيد مالي.`);
    } catch {
      setNotice("تعذر تسجيل قرار المالك. قد تكون المسودة غير جاهزة أو سبق اتخاذ قرار مختلف.");
    }
  };

  const createApprovedInventoryItem = async (requestId: string) => {
    setNotice("");
    try {
      const sku = itemSkus[requestId]?.trim() || "";
      const result = await createInventoryItem.mutateAsync({ requestId, sku });
      await reviewQueue.refetch();
      if (draft?.confirmation?.requestId === requestId) await exactReceipt.refetch();
      setNotice(`أُنشئ الصنف ${result.sku} بكمية صفر${result.reused ? " دون أثر مكرر" : ""}. لم تُنشأ حركة مخزون أو قيد محاسبي.`);
    } catch {
      setNotice("تعذر إنشاء الصنف. يلزم اعتماد المسودة، SKU فريد، وفتح بوابة بيانات التشغيل للمؤسسة.");
    }
  };

  const discardLocal = () => {
    discardScanDraft(window.localStorage, activeSession.tenantId, activeSession.email);
    setDraft(null); setIdentifier(""); setItemName(""); setLabelColor("DARK_PINK");
    setReceiptReadback("NO_RECEIPT");
    setNotice("حُذفت المسودة المحلية فقط. لم يتغير أي طلب خادمي سابق.");
  };

  const logoutEverywhere = async () => {
    if (logoutAllPending) return;
    setLogoutAllPending(true); setNotice("");
    try {
      const response = await fetch("/api/auth/logout-all", { method: "POST", credentials: "same-origin" });
      if (!response.ok) throw new Error("LOGOUT_ALL_FAILED");
      window.location.assign("/login");
    } catch {
      setNotice("تعذر إبطال جميع الجلسات. أعد المحاولة؛ لم تُعرض العملية كمنجزة.");
      setLogoutAllPending(false);
    }
  };

  const revokeBrowserSession = async (item: BrowserSessionSummary) => {
    if (sessionRevoking) return;
    setSessionRevoking(item.sessionId); setNotice("");
    try {
      const response = await fetchWithSessionRefresh("/api/auth/sessions/revoke", {
        method: "POST", credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionId: item.sessionId }),
      });
      if (!response.ok) throw new Error("SESSION_REVOKE_FAILED");
      const receipt = await response.json() as {
        revokedSessionId: number; currentSessionRevoked: boolean;
      };
      if (receipt.currentSessionRevoked) {
        window.location.assign("/login");
        return;
      }
      await loadBrowserSessions();
      completeJourneySection("SESSION_SECURITY");
      setNotice(`أُبطلت الجلسة ${receipt.revokedSessionId} وقُرئت القائمة راجعًا من الخادم.`);
    } catch {
      setNotice("تعذر إبطال الجلسة المحددة. لم تُعرض العملية كمنجزة.");
    } finally {
      setSessionRevoking(null);
    }
  };

  return <main className="setup" dir="rtl">
    <header><div><span className="eyebrow">HRB · الإعداد الأولي</span><h1>{identity?.legal_name || identity?.tenant_name || "تجهيز مؤسستك"}</h1><p>{activeSession.name} · {activeSession.email}</p></div><div className="actions"><button className="secondary" onClick={async () => { await logout.mutateAsync(); window.location.assign("/login"); }}>تسجيل الخروج</button><button className="secondary" disabled={logoutAllPending} onClick={() => void logoutEverywhere()}>{logoutAllPending ? "جارٍ الإبطال…" : "خروج من كل الأجهزة"}</button></div></header>
    <aside className="notice">نسخة تجهيز مستقلة. التشغيل اليومي غير متاح هنا. اعتماد البيانات والاتصالات له خطوات تحقق منفصلة.</aside>
    <section aria-label="استئناف رحلة الإعداد"><h2>متابعة الإعداد</h2>
      <p>هذه قراءة خادمية لآخر 20 زيارة مكتملة أو مفتوحة لهذا المستخدم والمؤسسة فقط.</p>
      {journeyVisitsLoading ? <p>جارٍ استرجاع نقطة الاستئناف…</p> : journeyVisits.length ? <>
        {journeyVisits.slice(0, 7).map(visit => <article key={visit.visitId}>
          <h3>{journeyPageLabels[visit.pageCode]} · {visit.state === "COMPLETED" ? "مكتمل" : visit.state === "BLOCKED" ? "متوقف بعائق" : visit.state === "STOPPED" ? "متوقف" : "قابل للاستئناف"}</h3>
          <p>آخر تحديث <time dateTime={visit.lastEventAt}>{new Date(visit.lastEventAt).toLocaleString("ar-SA")}</time>{visit.durationMs === null ? " · المدة غير مكتملة" : ` · ${Math.round(visit.durationMs / 1000)} ثانية`}</p>
          {journeySectionIds[visit.pageCode] && <button className="secondary" onClick={() => document.getElementById(journeySectionIds[visit.pageCode]!)?.scrollIntoView({ behavior: "smooth", block: "start" })}>فتح هذا القسم</button>}
        </article>)}
        {journeyVisitsTruncated && <p>توجد زيارات أقدم غير معروضة؛ لم تُقص أحداث زيارة ضمن القائمة الحالية.</p>}
      </> : <p>لا توجد نقطة استئناف خادمية بعد.</p>}
      <button className="secondary" disabled={journeyVisitsLoading} onClick={() => void loadJourneyVisits()}>تحديث القراءة الراجعة</button>
    </section>
    <div className="setup-grid"><div><CameraScan onRead={(value, type) => { setIdentifier(value); setIdentifierType(type); completeJourneySection("CAMERA_SCAN"); setNotice("تمت القراءة محليًا. أكمل تعريف العنصر واحفظ المسودة قبل التأكيد الخادمي."); }}/>
      <section id="onboarding-scan-draft"><h2>تعريف العنصر من الملصق</h2>
        <label>نوع الرمز<select value={identifierType} onChange={event => setIdentifierType(event.target.value as IdentifierType)}><option value="QR">QR</option><option value="BARCODE">باركود</option></select></label>
        <label>الرمز المقروء أو المدخل يدويًا<input value={identifier} maxLength={identifierLimit(identifierType)} onChange={event => setIdentifier(event.target.value)}/></label>
        <label>اسم العنصر المقترح<input value={itemName} maxLength={160} onChange={event => setItemName(event.target.value)} placeholder="اسم واضح يراجعه المالك"/></label>
        <label>لون الملصق<select value={labelColor} onChange={event => setLabelColor(event.target.value as LabelColor)}>{LABEL_COLORS.map(color => <option key={color} value={color}>{colorLabels[color]}</option>)}</select></label>
        <p>قراءة الرمز لا تثبت اسم المصنع أو التاريخ أو الدفعة أو الكمية. يدعم الحقل URI طويلًا في QR، لكنه لا يفسر حقول GS1 تلقائيًا.</p>
        {draft && <article aria-label="معاينة آخر مسودة محفوظة"><h3>معاينة آخر حفظ</h3>
          <p>{draft.itemName} · {draft.identifierType} · {colorLabels[draft.labelColor]}</p>
          <p>الإصدار المحلي {draft.revision} · آخر حفظ <time dateTime={draft.updatedAt}>{new Date(draft.updatedAt).toLocaleString("ar-SA")}</time></p>
          <p>{draft.confirmation
            ? receiptReadback === "MATCHED"
              ? `إيصال مطابق للخادم: ${draft.confirmation.requestId} · ${draft.confirmation.status}${draft.confirmation.resultReference ? ` · ${draft.confirmation.resultReference}` : ""}`
              : receiptReadback === "MISSING" ? "لم يجد الخادم الإيصال المحلي بالمعرف الدقيق داخل هذه المؤسسة."
                : receiptReadback === "ERROR" ? "تعذرت القراءة الراجعة من الخادم."
                  : "جارٍ التحقق من الإيصال المحلي مع الخادم…"
            : receiptReadback === "CONFLICT" ? "أُلغي إيصال محلي متعارض مع سجل الخادم." : "لم تُؤكد خادميًا بعد."}</p>
        </article>}
        <div className="actions"><button disabled={currentIdentifier.length < 2 || currentItemName.length < 2} onClick={saveLocalDraft}>حفظ المسودة محليًا</button><button disabled={prefill.isPending || !draftMatchesCurrent} onClick={() => void saveScan()}>تأكيد خادمي واحد</button>{draft && <button className="secondary" onClick={discardLocal}>حذف المسودة المحلية</button>}</div>
      </section>
    </div><div><section id="onboarding-business-identity"><h2>هوية المؤسسة</h2><label>الاسم النظامي<input value={legalName} placeholder={identity?.legal_name || identity?.tenant_name || "اسم المؤسسة"} onChange={event => setLegalName(event.target.value)} maxLength={256}/></label><label>السجل التجاري، إن توفر<input value={registration} onChange={event => setRegistration(event.target.value)} inputMode="numeric" maxLength={32}/></label><button disabled={submit.isPending || journey.isLoading || journey.isError} onClick={() => void saveIdentity()}>حفظ وإرسال للمراجعة</button></section>
      <section id="onboarding-owner-review"><h2>مراجعة المالك لمسودات العناصر</h2>
        {reviewQueue.isLoading ? <p>جارٍ استرجاع المسودات…</p> : reviewQueue.isError ? <><p role="alert">تعذر استرجاع مسودات هذه المؤسسة.</p><button onClick={() => void reviewQueue.refetch()}>إعادة المحاولة</button></> :
          reviewQueue.data?.length ? reviewQueue.data.map(item => <article key={item.requestId}>
            <h3>{item.itemDraft?.displayName || "مسودة بلا تعريف صالح"}</h3>
            <p>{item.identifierType} · {item.itemDraft ? colorLabels[item.itemDraft.labelColor] : "لون غير متاح"} · {item.status}</p>
            {["PREFILL_PENDING_CONFIRMATION", "PREFILLED"].includes(item.status) && <><label>سبب الرفض، عند الحاجة<input value={reviewReasons[item.requestId] || ""} maxLength={500} onChange={event => setReviewReasons(current => ({ ...current, [item.requestId]: event.target.value }))}/></label>
              <div className="actions"><button disabled={reviewPrefill.isPending || !item.itemDraft} onClick={() => void decideItemDraft(item.requestId, "APPROVE")}>اعتماد المسودة</button><button className="secondary" disabled={reviewPrefill.isPending || (reviewReasons[item.requestId]?.trim().length || 0) < 3} onClick={() => void decideItemDraft(item.requestId, "REJECT")}>رفض المسودة</button></div></>}
            {item.status === "CONFIRMED" && <>{item.resultReference ? <p>تم ربط المسودة بالصنف {item.resultReference}.</p> : <><label>SKU يحدده المالك<input value={itemSkus[item.requestId] || ""} maxLength={64} onChange={event => setItemSkus(current => ({ ...current, [item.requestId]: event.target.value }))}/></label><button disabled={createInventoryItem.isPending || (itemSkus[item.requestId]?.trim().length || 0) < 1} onClick={() => void createApprovedInventoryItem(item.requestId)}>إنشاء صنف بكمية صفر</button></>}</>}
          </article>) : <p>لا توجد مسودات عناصر للمراجعة.</p>}
        <p>الاعتماد هنا يثبت قرار المالك على المسودة فقط؛ إنشاء الصنف والحركة والمحاسبة تبقى بوابات مستقلة.</p>
      </section>
      <section id="onboarding-session-security"><h2>أجهزتك وجلساتك النشطة</h2>
        <p>لا تُعرض عناوين الشبكة أو بصمة المتصفح الخام. يمكنك إنهاء جهاز واحد دون إسقاط بقية الأجهزة.</p>
        {sessionsLoading ? <p>جارٍ استرجاع الجلسات…</p> : browserSessions.length ? browserSessions.map(item => <article key={item.sessionId}>
          <h3>{deviceLabels[item.device]} · {browserLabels[item.browser]}{item.current ? " · هذه الجلسة" : ""}</h3>
          <p>بدأت <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString("ar-SA")}</time> · تنتهي <time dateTime={item.expiresAt}>{new Date(item.expiresAt).toLocaleString("ar-SA")}</time></p>
          <button className="secondary" disabled={sessionRevoking !== null} onClick={() => void revokeBrowserSession(item)}>
            {sessionRevoking === item.sessionId ? "جارٍ الإبطال…" : item.current ? "إنهاء هذه الجلسة" : "إنهاء جلسة هذا الجهاز"}
          </button>
        </article>) : <p>لا توجد جلسات نشطة معروضة.</p>}
        <button className="secondary" disabled={sessionsLoading} onClick={() => void loadBrowserSessions(true)}>تحديث القائمة</button>
      </section>
      <section id="onboarding-status-review"><h2>حالة التجهيز</h2>{journey.isError ? <><p role="alert">تعذر استرجاع حالة المؤسسة.</p><button onClick={() => void journey.refetch()}>إعادة المحاولة</button></> : journey.isLoading ? <p>جارٍ استرجاع البيانات…</p> : <><p>حالة الهوية: {identity?.verification_status || "لم تُرسل"}</p><p>بيانات التشغيل: {journey.data?.realDataAllowed ? "مسموحة وفق صلاحيات المؤسسة" : "مقفلة حتى استيفاء متطلبات الاعتماد"}</p><p>الربط بالأجهزة والمزودين: يحتاج اختبارًا وتفويضًا لكل خدمة؛ لا تعني قراءة الرمز نجاح الربط.</p><button className="secondary" onClick={() => { completeJourneySection("STATUS_REVIEW"); void loadJourneyVisits(); }}>تأكيد مراجعة الحالة</button></>}</section>
    </div></div>{notice && <p className="notice" role="status">{notice}</p>}
  </main>;
}
createRoot(document.getElementById("root")!).render(<trpc.Provider client={client} queryClient={queryClient}><QueryClientProvider client={queryClient}><Setup/></QueryClientProvider></trpc.Provider>);


