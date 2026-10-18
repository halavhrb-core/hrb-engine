import { useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink } from "@trpc/client";
import superjson from "superjson";
import LoginPage from "../pages/LoginPage";
import { trpc } from "./trpc";
import { CameraScan } from "./CameraScan";
import "./style.css";

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
const client = trpc.createClient({ links: [httpBatchLink({ url: "/api/trpc", transformer: superjson })] });

function Setup() {
  const session = trpc.auth.me.useQuery();
  const journey = trpc.businessOnboarding.journey.useQuery(undefined, { enabled: Boolean(session.data) });
  const submit = trpc.businessOnboarding.submitBusinessIdentity.useMutation();
  const prefill = trpc.businessOnboarding.requestBusinessPrefill.useMutation();
  const logout = trpc.auth.logout.useMutation();
  const [legalName, setLegalName] = useState("");
  const [registration, setRegistration] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [identifierType, setIdentifierType] = useState<"QR" | "BARCODE">("QR");
  const [notice, setNotice] = useState("");
  const [savedIdentifier, setSavedIdentifier] = useState("");
  if (session.isLoading) return <main className="setup"><p role="status">جارٍ التحقق من الجلسة…</p></main>;
  if (session.isError) return <main className="setup"><h1>تعذر التحقق من الجلسة</h1><button onClick={() => void session.refetch()}>إعادة المحاولة</button></main>;
  if (!session.data) return <LoginPage/>;
  const identity = journey.data?.identity as { legal_name?: string; tenant_name?: string; verification_status?: string } | undefined;
  const saveIdentity = async () => {
    setNotice("");
    try {
      const result = await submit.mutateAsync({ legalName: legalName.trim() || identity?.legal_name || identity?.tenant_name || "", commercialRegistration: registration.trim() || undefined });
      setRegistration(""); await journey.refetch();
      setNotice(result.verificationStatus === "PENDING" ? "حُفظت هوية المؤسسة للمراجعة. لم تُعتمد الهوية أو تُفتح بيانات التشغيل." : "حُفظ الطلب؛ راجع حالة المراجعة.");
    } catch { setNotice("تعذر حفظ هوية المؤسسة. تحقق من البيانات والاتصال ثم أعد المحاولة."); }
  };
  const saveScan = async () => {
    if (!identifier.trim() || savedIdentifier === `${identifierType}:${identifier.trim()}` || prefill.isPending) return;
    try {
      const result = await prefill.mutateAsync({ identifierType, identifier: identifier.trim() });
      setSavedIdentifier(`${identifierType}:${identifier.trim()}`);
      setNotice(`حُفظ طلب القراءة ${result.requestId}. البيانات تنتظر المراجعة؛ لم يُنفذ بحث خارجي أو إنشاء صنف.`);
    } catch { setNotice("تعذر تأكيد حفظ طلب القراءة. راجع السجل قبل إعادة المحاولة لتجنب التكرار."); }
  };
  return <main className="setup" dir="rtl">
    <header><div><span className="eyebrow">HRB · الإعداد الأولي</span><h1>{identity?.legal_name || identity?.tenant_name || "تجهيز مؤسستك"}</h1><p>{session.data.name} · {session.data.email}</p></div><button className="secondary" onClick={async () => { await logout.mutateAsync(); window.location.assign("/login"); }}>تسجيل الخروج</button></header>
    <aside className="notice">نسخة تجهيز مستقلة. التشغيل اليومي غير متاح هنا. اعتماد البيانات والاتصالات له خطوات تحقق منفصلة.</aside>
    <div className="setup-grid"><div><CameraScan onRead={(value, type) => { setIdentifier(value); setIdentifierType(type); }}/>
      <section><h2>مراجعة الرمز</h2><label>نوع الرمز<select value={identifierType} onChange={event => setIdentifierType(event.target.value as "QR" | "BARCODE")}><option value="QR">QR</option><option value="BARCODE">باركود</option></select></label><label>الرمز المقروء أو المدخل يدويًا<input value={identifier} maxLength={256} onChange={event => setIdentifier(event.target.value)}/></label><p>قراءة الرمز لا تثبت اسم المصنع أو تاريخ المنتج أو كميته. تُستكمل البيانات من مصدر موثوق.</p><button disabled={prefill.isPending || identifier.trim().length < 2 || savedIdentifier === `${identifierType}:${identifier.trim()}`} onClick={() => void saveScan()}>تأكيد طلب القراءة</button></section>
    </div><div><section><h2>هوية المؤسسة</h2><label>الاسم النظامي<input value={legalName} placeholder={identity?.legal_name || identity?.tenant_name || "اسم المؤسسة"} onChange={event => setLegalName(event.target.value)} maxLength={256}/></label><label>السجل التجاري، إن توفر<input value={registration} onChange={event => setRegistration(event.target.value)} inputMode="numeric" maxLength={32}/></label><button disabled={submit.isPending || journey.isLoading || journey.isError} onClick={() => void saveIdentity()}>حفظ وإرسال للمراجعة</button></section>
      <section><h2>حالة التجهيز</h2>{journey.isError ? <><p role="alert">تعذر استرجاع حالة المؤسسة.</p><button onClick={() => void journey.refetch()}>إعادة المحاولة</button></> : journey.isLoading ? <p>جارٍ استرجاع البيانات…</p> : <><p>حالة الهوية: {identity?.verification_status || "لم تُرسل"}</p><p>بيانات التشغيل: {journey.data?.realDataAllowed ? "مسموحة وفق صلاحيات المؤسسة" : "مقفلة حتى استيفاء متطلبات الاعتماد"}</p><p>الربط بالأجهزة والمزودين: يحتاج اختبارًا وتفويضًا لكل خدمة؛ لا تعني قراءة الرمز نجاح الربط.</p></>}</section>
    </div></div>{notice && <p className="notice" role="status">{notice}</p>}
  </main>;
}
createRoot(document.getElementById("root")!).render(<trpc.Provider client={client} queryClient={queryClient}><QueryClientProvider client={queryClient}><Setup/></QueryClientProvider></trpc.Provider>);
