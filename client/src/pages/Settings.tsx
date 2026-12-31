import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Bell,
  Bot,
  BriefcaseBusiness,
  Building2,
  Camera,
  CheckCircle2,
  Code2,
  FileSignature,
  FileText,
  FolderOpen,
  HelpCircle,
  Languages,
  Laptop,
  Loader2,
  LockKeyhole,
  Moon,
  Network,
  PlugZap,
  Power,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  UserRound,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { trpc } from "@/lib/trpc";
import { PhoneLinkSettings } from "@/components/PhoneLogin";
import { useTheme, type Theme } from "@/contexts/ThemeContext";
import { captureNativePhotoFile, nativeRuntime } from "@/lib/nativeRuntime";

function Switch({ checked, onChange, disabled = false }: { checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 rounded-full transition ${checked ? "bg-primary" : "bg-muted-foreground/25"} disabled:opacity-50`}
    >
      <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition ${checked ? "right-6" : "right-1"}`} />
    </button>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="px-1 text-sm font-extrabold text-muted-foreground">{title}</h2>
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">{children}</div>
    </section>
  );
}

function Row({ icon: Icon, title, description, action, onClick }: { icon: any; title: string; description?: string; action?: React.ReactNode; onClick?: () => void }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag type={onClick ? "button" : undefined} onClick={onClick} className="flex w-full items-center gap-3 border-b border-border px-4 py-4 text-right last:border-b-0">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted"><Icon className="h-5 w-5 text-muted-foreground" /></span>
      <span className="min-w-0 flex-1"><span className="block font-bold text-foreground">{title}</span>{description ? <span className="mt-1 block text-xs leading-5 text-muted-foreground">{description}</span> : null}</span>
      {action ?? (onClick ? <ArrowLeft className="h-4 w-4 text-muted-foreground" /> : null)}
    </Tag>
  );
}

export default function Settings() {
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();
  const modules = trpc.modules.current.useQuery(undefined, { retry: 1 });
  const platformOwner = modules.data?.access.isPlatformOwner === true;
  const admission = trpc.system.admissionStatus.useQuery(undefined, { retry: 1 });
  const journey = trpc.businessOnboarding.journey.useQuery(undefined, { retry: 1 });
  const account = trpc.system.accountExperience.useQuery(undefined, { retry: 1 });
  const signatureRequests = trpc.system.signatureRequests.useQuery(undefined, { retry: 1, enabled: Boolean(account.data) });
  const updateExperience = trpc.system.updateAccountExperience.useMutation({ onSuccess: () => void account.refetch() });
  const requestClosure = trpc.system.requestAccountClosure.useMutation({ onSuccess: () => void account.refetch() });
  const cancelClosure = trpc.system.cancelAccountClosure.useMutation({ onSuccess: () => void account.refetch() });
  const support = trpc.system.createSupportRequest.useMutation();
  const createSignature = trpc.system.createSignatureDraft.useMutation({ onSuccess: () => void signatureRequests.refetch() });

  const [online, setOnline] = useState(() => typeof navigator === "undefined" ? true : navigator.onLine);
  const [nativeConnection, setNativeConnection] = useState<string | null>(null);
  const [nativePushStatus, setNativePushStatus] = useState<string | null>(null);
  const pushReadiness = trpc.nativeMobile.pushReadiness.useQuery(undefined, { enabled: Boolean(nativeRuntime()), retry: 1 });
  const registerNativePush = trpc.nativeMobile.registerPushDevice.useMutation({
    onSuccess: () => {
      setNativePushStatus("تم ربط هذا iPhone بخادم HRB؛ جارٍ فحص قناة Apple…");
      void pushReadiness.refetch().then(({ data }) => {
        setNativePushStatus(data?.deliveryReady
          ? "تم ربط هذا iPhone وقناة Apple APNs جاهزة."
          : "تم ربط هذا iPhone، لكن بيانات اعتماد Apple APNs لم تُجهز على الخادم بعد.");
      });
    },
    onError: () => setNativePushStatus("تم منح الإذن، لكن تعذر ربط رمز الجهاز بخادم HRB."),
  });
  const sendTestPush = trpc.nativeMobile.sendTestPush.useMutation({
    onSuccess: result => {
      setNativePushStatus(result.sent > 0
        ? `وصل طلب الاختبار إلى Apple بنجاح (${result.sent}/${result.attempted}).`
        : "لم ينجح إرسال إشعار الاختبار؛ أعد المحاولة بعد التحقق من إعداد Apple.");
      void pushReadiness.refetch();
    },
    onError: error => setNativePushStatus(error.message === "PUSH_TEST_RATE_LIMITED"
      ? "تم إرسال اختبار قبل قليل؛ انتظر 30 ثانية ثم أعد المحاولة."
      : "تعذر إرسال إشعار الاختبار من الخادم."),
  });
  const [localFiles, setLocalFiles] = useState<string[]>([]);
  const [supportSubject, setSupportSubject] = useState("");
  const [supportMessage, setSupportMessage] = useState("");
  const [signatureTitle, setSignatureTitle] = useState("");
  const [signatureEmail, setSignatureEmail] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const prefs = account.data?.preferences;
  const loading = admission.isLoading || journey.isLoading || account.isLoading;
  const blocked = admission.isError || journey.isError || account.isError;
  const allowed = admission.data?.allowed === true;

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  useEffect(() => {
    const runtime = nativeRuntime();
    if (!runtime) return;

    void runtime.getNetworkStatus().then((status) => {
      setOnline(status.connected);
      setNativeConnection(status.connectionType);
    }).catch(() => setNativeConnection("unknown"));

    const onNativeNetwork = (event: Event) => {
      const detail = (event as CustomEvent<{ connected?: boolean; connectionType?: string }>).detail;
      if (typeof detail?.connected === "boolean") setOnline(detail.connected);
      if (detail?.connectionType) setNativeConnection(detail.connectionType);
    };
    window.addEventListener("hrb:native:network", onNativeNetwork);
    return () => window.removeEventListener("hrb:native:network", onNativeNetwork);
  }, []);

  useEffect(() => {
    const runtime = nativeRuntime();
    if (!runtime) return;
    const onPushToken = (event: Event) => {
      const token = (event as CustomEvent<{ value?: string }>).detail?.value?.trim();
      if (!token) return;
      setNativePushStatus("تم استلام رمز APNs؛ جارٍ ربط الجهاز بخادم HRB…");
      void runtime.getAppInfo().then((info) => registerNativePush.mutate({
        platform: "ios",
        appId: "com.halavhrb.hrb",
        token,
        appVersion: typeof info.version === "string" ? info.version : undefined,
        buildNumber: typeof info.build === "string" ? info.build : undefined,
      })).catch(() => registerNativePush.mutate({
        platform: "ios", appId: "com.halavhrb.hrb", token,
      }));
    };
    window.addEventListener("hrb:native:push-token", onPushToken);
    return () => window.removeEventListener("hrb:native:push-token", onPushToken);
  }, [registerNativePush.mutate]);

  useEffect(() => {
    const stored = prefs?.theme;
    if ((stored === "system" || stored === "light" || stored === "dark") && stored !== theme) setTheme(stored);
  }, [prefs?.theme]);

  const save = (patch: Parameters<typeof updateExperience.mutate>[0]) => updateExperience.mutate(patch);
  const workspaces = ((account.data?.workspaces ?? []) as any[]).filter(item => item.tenant_id === modules.data?.tenant.id);
  const devices = (account.data?.devices ?? []) as any[];
  const guestWorkspaces = workspaces.filter(item => String(item.tenant_role ?? "").toLowerCase().includes("guest"));
  const ownWorkspaces = workspaces.filter(item => !guestWorkspaces.includes(item));
  const profile = account.data?.profile;
  const initials = useMemo(() => String(profile?.name || profile?.email || "HRB").split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase(), [profile]);

  const pickLocal = (files: FileList | null) => {
    if (!files) return;
    setLocalFiles(Array.from(files).map(file => `${file.name} · ${(file.size / 1024).toFixed(1)} KB`));
  };

  const selectTheme = (next: Theme) => {
    setTheme(next);
    save({ theme: next });
  };

  return (
    <main className="mx-auto max-w-5xl space-y-7 p-4 pb-24 md:p-6" dir="rtl">
      <header className="flex items-start justify-between gap-4">
        <div><p className="text-xs font-semibold text-blue-600">الحساب ومركز الإعدادات</p><h1 className="mt-1 text-3xl font-black text-foreground">حساب HRB</h1><p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">حساب واحد، مساحات العمل، الأجهزة، الخصوصية، الموصلات وأدوات المالك من مكان واحد. لا تعرض هذه الصفحة اسم منشأة أو ادعاء امتثال ثابتاً؛ الحالات النظامية تُقرأ من سجل التفعيل الموثق.</p></div>
        <button type="button" onClick={() => navigate(platformOwner ? "/command" : "/workspace")} className="rounded-xl border border-border px-3 py-2 text-sm font-bold">مركز القيادة</button>
      </header>

      {loading ? <section className="flex min-h-48 items-center justify-center rounded-2xl border border-border bg-card"><Loader2 className="h-7 w-7 animate-spin text-primary" /></section> : blocked ? <section className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">تعذر قراءة إعدادات الحساب من الخادم. لم يتم استبدالها بقيم وهمية.</section> : <>
        <section className="rounded-3xl border border-border bg-card p-5 shadow-sm md:p-6">
          <div className="flex items-center gap-4"><div className="grid size-20 shrink-0 place-items-center rounded-full bg-primary/15 text-2xl font-black text-primary">{initials}</div><div className="min-w-0 flex-1"><h2 className="truncate text-xl font-black">{profile?.name || "حساب HRB"}</h2><p className="truncate text-sm text-muted-foreground">{profile?.email || "لا يوجد بريد معروض"}</p><div className="mt-2 flex flex-wrap gap-2"><span className="rounded-full bg-muted px-2.5 py-1 text-xs font-bold">{profile?.role}</span><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${online ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{online ? "متصل" : "دون اتصال"}</span></div></div></div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2"><button type="button" onClick={() => save({ outOfOffice: !prefs?.outOfOffice })} className={`rounded-2xl border p-4 text-right ${prefs?.outOfOffice ? "border-amber-300 bg-amber-50" : "border-border"}`}><BriefcaseBusiness className="mb-3 h-5 w-5"/><p className="font-bold">خارج المكتب</p><p className="mt-1 text-xs text-muted-foreground">{prefs?.outOfOffice ? "قيد التشغيل" : "متوقف"}</p></button><button type="button" onClick={() => save({ doNotDisturb: !prefs?.doNotDisturb })} className={`rounded-2xl border p-4 text-right ${prefs?.doNotDisturb ? "border-blue-300 bg-blue-50" : "border-border"}`}><Bell className="mb-3 h-5 w-5"/><p className="font-bold">عدم الإزعاج</p><p className="mt-1 text-xs text-muted-foreground">{prefs?.doNotDisturb ? "قيد التشغيل" : "متوقف"}</p></button></div>
        </section>

        {profile?.role === "user" && modules.data?.access.shell === "TENANT_USER" &&
          modules.data.access.isPlatformOwner === false &&
          !["owner", "admin", "super_admin"].includes(modules.data.access.role.toLowerCase()) &&
          !modules.data.access.permissions.includes("*") && (
            <PhoneLinkSettings key={profile.id} />
          )}

        <Section title="مساحات العمل">
          <Row icon={Building2} title={`مساحاتك (${ownWorkspaces.length})`} description={ownWorkspaces.length ? ownWorkspaces.map(item => `${item.tenant_name} · ${item.tenant_role}`).join("، ") : "لا توجد عضوية مساحة عمل مثبتة"} onClick={() => navigate("/workspace")} />
        </Section>

        <Section title="المظهر واللغة والإشعارات">
          <div className="p-4"><p className="mb-3 flex items-center gap-2 font-bold"><Sun className="h-4 w-4"/>المظهر</p><div className="grid grid-cols-3 gap-2">{(["system", "light", "dark"] as Theme[]).map(value => <button key={value} type="button" onClick={() => selectTheme(value)} className={`rounded-xl border px-3 py-3 text-sm font-bold ${theme === value ? "border-primary bg-primary/10 text-primary" : "border-border"}`}>{value === "system" ? "تلقائي" : value === "light" ? "فاتح" : "داكن"}</button>)}</div></div>
          <Row icon={Languages} title="اللغة" description={`التفضيل الحالي: ${prefs?.language === "en" ? "English" : "العربية"}`} action={<select value={prefs?.language || "ar"} onChange={event => save({ language: event.target.value as "ar" | "en" })} className="rounded-lg border border-border bg-background px-2 py-1 text-sm"><option value="ar">العربية</option><option value="en">English</option></select>} />
          <Row
            icon={Bell}
            title="إشعارات الدفع"
            description={nativeRuntime()
              ? nativePushStatus ?? (pushReadiness.isLoading
                ? "جارٍ فحص جاهزية إشعارات iPhone…"
                : pushReadiness.isError
                  ? "تعذر فحص جاهزية إشعارات iPhone من الخادم."
                  : pushReadiness.data?.deliveryReady
                  ? `جاهز للإرسال عبر Apple APNs · ${pushReadiness.data.enabledDevices} جهاز مرتبط.`
                  : (pushReadiness.data?.enabledDevices ?? 0) > 0
                    ? "الجهاز مرتبط بـ HRB، لكن بيانات اعتماد Apple APNs لم تُجهز على الخادم بعد."
                    : "فعّل الإشعارات على iPhone لربط هذا الجهاز بحسابك في HRB.")
              : "يحفظ HRB التفضيل؛ إرسال Web Push يتطلب قناة دفع موثقة على الخادم."}
            action={nativeRuntime() ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setNativePushStatus("جارٍ طلب إذن الإشعارات من iPhone…");
                    void nativeRuntime()!.registerForPush().then(({ granted }) => {
                      setNativePushStatus(granted
                        ? "تم منح إذن الإشعارات؛ جارٍ انتظار رمز APNs وربطه بخادم HRB…"
                        : "لم يمنح iPhone إذن الإشعارات.");
                      if (granted) save({ pushNotifications: true });
                    }).catch(() => setNativePushStatus("تعذر تسجيل الإشعارات على هذا الجهاز."));
                  }}
                  className="rounded-lg border border-border px-3 py-2 text-xs font-bold"
                >
                  تفعيل على iPhone
                </button>
                {pushReadiness.data?.deliveryReady ? (
                  <button
                    type="button"
                    disabled={sendTestPush.isPending}
                    onClick={() => {
                      setNativePushStatus("جارٍ إرسال إشعار اختبار عبر Apple…");
                      sendTestPush.mutate();
                    }}
                    className="rounded-lg border border-border px-3 py-2 text-xs font-bold disabled:opacity-50"
                  >
                    {sendTestPush.isPending ? "جارٍ الإرسال…" : "إرسال اختبار"}
                  </button>
                ) : null}
              </div>
            ) : (
              <Switch checked={Boolean(prefs?.pushNotifications)} onChange={value => save({ pushNotifications: value })} />
            )}
          />
          <Row icon={Sparkles} title="قناة الميزات التجريبية" description="تفضيل للمستخدم فقط؛ لا يفتح بيانات حقيقية ولا يتجاوز بوابات القبول." action={<Switch checked={Boolean(prefs?.betaChannel)} onChange={value => save({ betaChannel: value })} />} />
        </Section>

        <Section title="الأجهزة والملفات والمزامنة">
          <Row icon={devices.some(item => String(item.device_info || "").toLowerCase().includes("iphone")) ? Smartphone : Laptop} title={`الأجهزة والجلسات (${devices.length})`} description={devices.length ? devices.slice(0, 3).map(item => String(item.device_info || `جلسة ${item.id}`)).join("، ") : "لا توجد جلسات جهاز معروضة"} />
          <Row
            icon={online ? Wifi : WifiOff}
            title="حالة المزامنة"
            description={online
              ? `الاتصال متاح${nativeConnection ? ` عبر ${nativeConnection}` : ""}. عمليات API لا تُخزن في Service Worker.`
              : "الواجهة الأساسية يمكن أن تعمل دون اتصال بعد تثبيت PWA؛ الكتابات تنتظر عودة الاتصال ولا تُرسل تلقائياً من مخزن خفي."}
          />
          <Row icon={FolderOpen} title="الوصول إلى ملفات الجهاز" description={localFiles.length ? localFiles.join("، ") : "اختيار محلي فقط؛ لا يتم رفع الملف إلى HRB دون إجراء رفع صريح."} action={<><input ref={fileRef} type="file" multiple className="hidden" onChange={event => pickLocal(event.target.files)} /><button type="button" onClick={() => fileRef.current?.click()} className="rounded-lg border border-border px-3 py-2 text-xs font-bold">اختيار</button></>} />
          <Row
            icon={Camera}
            title="التقاط صورة مستند"
            description="التقاط محلي من الكاميرا؛ لا نسخ تلقائي لألبوم الصور ولا رفع خلفي."
            action={<>
              <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={event => pickLocal(event.target.files)} />
              <button
                type="button"
                onClick={() => {
                  if (!nativeRuntime()) {
                    cameraRef.current?.click();
                    return;
                  }
                  void captureNativePhotoFile("hrb-document").then((file) => {
                    if (file) setLocalFiles([`${file.name} · ${(file.size / 1024).toFixed(1)} KB`]);
                  }).catch(() => cameraRef.current?.click());
                }}
                className="rounded-lg border border-border px-3 py-2 text-xs font-bold"
              >
                فتح الكاميرا
              </button>
            </>}
          />
          <Row icon={Power} title="الواجهة دون اتصال" description="Service Worker يخزن غلاف التطبيق والملفات الثابتة فقط، وليس API أو بيانات الأعمال." action={<Switch checked={Boolean(prefs?.offlineShellEnabled)} onChange={value => save({ offlineShellEnabled: value })} />} />
        </Section>

        <Section title="أدوات HRB">
          <Row icon={Network} title="ربط بيانات المؤسسة" description="قراءة مقيدة من مصدر المالك دون كتابة رجعية على المصدر" onClick={() => navigate("/owner/connect-source")} />
          {platformOwner && <Row icon={Bot} title="مزودو الذكاء الاصطناعي" description="النماذج، الميزانيات، الحالة والمفاتيح المشفرة" onClick={() => navigate("/settings/ai-providers")} />}
          <Row icon={PlugZap} title="مركز الربط والتكامل" description="حالة الاتصال والتفويض والفحص الحقيقي لكل خدمة" onClick={() => navigate("/integrations")} />
          <Row icon={Network} title="كتالوج الموصلات" description="ERP وPOS والكاميرات والحساسات والمصادر الاختيارية" onClick={() => navigate("/owner/connector-catalog")} />
          {platformOwner && <Row icon={Network} title="Agent Console" description="الوكلاء المسجلون وعزل مصادرهم" onClick={() => navigate("/admin/agent-console")} />}
          {platformOwner && <Row icon={Code2} title="أدوات المطور والمالك" description="المصادر، المراقبة، سجل النشاط ومركز الأوامر" onClick={() => navigate("/admin/source-manager")} />}
          <Row icon={FileText} title="المستندات" description="الأرشيف، البحث، الموافقات والتوقيعات" onClick={() => navigate("/documents")} />
        </Section>

        <Section title="طلبات التوقيع">
          <div className="space-y-3 p-4"><div className="grid gap-2 md:grid-cols-2"><input value={signatureTitle} onChange={event => setSignatureTitle(event.target.value)} placeholder="عنوان المستند" className="min-h-11 rounded-xl border border-border bg-background px-3 text-sm"/><input value={signatureEmail} onChange={event => setSignatureEmail(event.target.value)} placeholder="بريد المستلم (اختياري)" className="min-h-11 rounded-xl border border-border bg-background px-3 text-sm"/></div><button type="button" disabled={!signatureTitle.trim() || createSignature.isPending} onClick={() => createSignature.mutate({ title: signatureTitle.trim(), recipientEmail: signatureEmail.trim() || undefined })} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-50"><FileSignature className="h-4 w-4"/>إنشاء مسودة طلب توقيع</button><p className="text-xs leading-5 text-muted-foreground">إنشاء المسودة لا يرسل بريدًا ولا يوقع قانونيًا خارج HRB. الربط مع مزود توقيع خارجي يحتاج اعتمادًا منفصلًا.</p>{signatureRequests.data?.length ? <div className="space-y-2">{signatureRequests.data.slice(0, 5).map((item: any) => <div key={item.id} className="rounded-xl bg-muted/50 p-3 text-sm"><span className="font-bold">{item.title}</span><span className="mr-2 text-xs text-muted-foreground">{item.status}</span></div>)}</div> : null}</div>
        </Section>

        <Section title="الدعم والحساب">
          <div className="space-y-3 p-4"><p className="flex items-center gap-2 font-bold"><HelpCircle className="h-4 w-4"/>اتصل بالدعم</p><input value={supportSubject} onChange={event => setSupportSubject(event.target.value)} placeholder="موضوع الطلب" className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"/><textarea value={supportMessage} onChange={event => setSupportMessage(event.target.value)} placeholder="اكتب التفاصيل" className="min-h-28 w-full rounded-xl border border-border bg-background p-3 text-sm"/><button type="button" disabled={supportSubject.trim().length < 3 || supportMessage.trim().length < 5 || support.isPending} onClick={() => support.mutate({ subject: supportSubject.trim(), message: supportMessage.trim() })} className="rounded-xl border border-border px-4 py-2 text-sm font-bold disabled:opacity-50">إنشاء طلب دعم</button>{support.isSuccess ? <p className="text-sm font-bold text-emerald-700">تم تسجيل طلب الدعم داخل HRB.</p> : null}</div>
          <Row icon={ShieldCheck} title="الخصوصية" description="إدارة الموافقات وسحبها" onClick={() => navigate("/privacy")} />
          <Row icon={FileText} title="الشروط والسياسات" description="المصدر النظامي داخل HRB؛ لا تُفتح صفحة خارجية تلقائيًا." onClick={() => navigate("/documents")} />
          <div className="p-4"><div className="rounded-xl border border-red-200 bg-red-50 p-4"><h3 className="font-bold text-red-900">إغلاق الحساب</h3><p className="mt-1 text-xs leading-5 text-red-700">هذا الزر يسجل طلب مراجعة فقط. لا يحذف المستخدم أو بيانات المؤسسة ولا ينفذ حذفًا نهائيًا.</p>{account.data?.pendingClosure ? <button type="button" onClick={() => cancelClosure.mutate()} className="mt-3 rounded-lg border border-red-300 bg-white px-3 py-2 text-xs font-bold text-red-800">إلغاء طلب الإغلاق المعلّق</button> : <button type="button" onClick={() => requestClosure.mutate({ reason: "USER_SELF_SERVICE_REQUEST" })} className="mt-3 rounded-lg bg-red-700 px-3 py-2 text-xs font-bold text-white">طلب مراجعة إغلاق الحساب</button>}</div></div>
        </Section>

        <section className="grid gap-5 lg:grid-cols-2">
          <article className="rounded-2xl border border-border bg-card p-5 shadow-sm"><div className="flex items-start gap-3"><Building2 className="mt-0.5 h-6 w-6 text-blue-600"/><div><h2 className="font-bold">رحلة تفعيل المنشأة</h2><p className="mt-1 text-sm leading-6 text-muted-foreground">التجربة وقوالب الأدوار وربط المصادر تبقى مقيدة بالمؤسسة الحالية.</p></div></div><div className="mt-4 rounded-xl bg-muted/40 p-3 text-sm">الحالة: <b>{String(journey.data?.journey?.activation_status ?? "EXPLORATION")}</b></div><div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => navigate("/activation")} className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">فتح التفعيل</button><button type="button" onClick={() => navigate("/onboarding/data")} className="rounded-xl border border-border px-4 py-2 text-sm font-bold">إدخال أو نقل البيانات</button><button type="button" onClick={() => navigate("/owner/connect-source")} className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-bold text-blue-800">ربط مصدر</button></div></article>
          <article className={`rounded-2xl border p-5 shadow-sm ${allowed ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"}`}><div className="flex items-start gap-3"><ShieldCheck className={`mt-0.5 h-6 w-6 ${allowed ? "text-emerald-700" : "text-amber-700"}`}/><div><h2 className="font-bold">بوابة القبول النظامي للبيانات</h2><p className="mt-1 text-sm leading-6 text-muted-foreground">{allowed ? "مفتوحة للمسارات التي اجتازت شروطها." : "مقفلة حتى تكتمل متطلبات التحقق والخصوصية والعزل والإقامة والاشتراك."}</p></div></div>{!allowed && admission.data?.reasonCodes.length ? <div className="mt-4 flex flex-wrap gap-2">{admission.data.reasonCodes.map(reason => <span key={reason} className="rounded-full bg-white/70 px-2.5 py-1 font-mono text-xs text-amber-900">{reason}</span>)}</div> : null}</article>
          <article className="rounded-2xl border border-border bg-card p-5 shadow-sm lg:col-span-2"><div className="flex items-start gap-3"><LockKeyhole className="mt-0.5 h-6 w-6 text-slate-600"/><div><h2 className="font-bold">التكاملات والمصادر</h2><p className="mt-1 text-sm leading-6 text-muted-foreground">كل مصدر يبدأ بالقراءة فقط ثم لقطة خام وخريطة وتجربة جافة ومراجعة وتسوية. لا اعتماد مخزن في المتصفح.</p></div></div><div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => navigate("/owner/operational-events")} className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-bold text-blue-800">الكاشير والكاميرات والحساسات</button><button type="button" onClick={() => navigate("/owner/connector-catalog")} className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-bold">كتالوج مصادر المؤسسة</button></div></article>
        </section>
      </>}
    </main>
  );
}
