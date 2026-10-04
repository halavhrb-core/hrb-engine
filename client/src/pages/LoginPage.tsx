import { trpc } from "@/lib/trpc";
import { isNativeShell } from "@/lib/nativeRuntime";
import {
  AlertTriangle,
  Building2,
  KeyRound,
  Loader2,
  LogIn,
  Mail,
  RefreshCw,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import { useEffect, useState } from "react";

const BLOCKER_EXPLANATIONS: Record<string, string> = {
  MISSING_CONFIGURATION: "إعداد Microsoft غير مسجل بعد.",
  INVALID_CLIENT_ID: "معرّف التطبيق غير صالح.",
  INVALID_TENANT_ID: "معرّف المستأجر غير صالح.",
  INVALID_REDIRECT_URI: "رابط العودة لا يطابق الرابط المعتمد.",
  NO_ACCOUNT_TYPES_ENABLED: "لم يتم تفعيل نوع حساب مسموح.",
  MISSING_SCOPE_OPENID: "نطاق openid مفقود.",
  MISSING_SCOPE_PROFILE: "نطاق profile مفقود.",
  MISSING_SCOPE_EMAIL: "نطاق email مفقود.",
  MISSING_MICROSOFT_CLIENT_SECRET: "اعتماد Microsoft السري غير مكتمل على الخادم.",
};

const MICROSOFT_REASON_EXPLANATIONS: Record<string, string> = {
  provider_store_unavailable: "تعذّر الوصول إلى مخزن إعداد Microsoft حالياً.",
  configuration_incomplete: "إعداد Microsoft غير مكتمل بعد.",
  provider_disabled: "Microsoft مكتمل الإعداد لكنه معطّل إدارياً.",
};

const CALLBACK_ERROR_EXPLANATIONS: Record<string, string> = {
  account_already_exists: "هذا الحساب موجود بالفعل. استخدم تسجيل الدخول؛ لم ننشئ حساباً مكرراً.",
  google_signup_failed: "لم يكتمل إنشاء الحساب عبر Google. لم يُنشأ حساب غير موثّق.",
  microsoft_signup_failed: "لم يكتمل إنشاء الحساب عبر Microsoft. لم يُنشأ حساب غير موثّق.",
  microsoft_callback_failed: "لم تكتمل محاولة Microsoft. يمكنك إعادة المحاولة أو استخدام البريد.",
  oauth_failed: "لم تكتمل محاولة الدخول عبر المزود. لم تُنشأ جلسة غير موثقة.",
};

type EntryMode = "login" | "signup" | "forgot";
type MethodState = { password: boolean; microsoft: boolean; emailOtp?: { configured: boolean } } | null;
type OAuthProviderMap = {
  google?: { configured: boolean };
  microsoft?: { configured: boolean };
} | null;

function useCallbackError() {
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setCode(params.get("auth_error") ?? params.get("error"));
  }, []);
  return code;
}

function useAuthMethods() {
  const [methods, setMethods] = useState<MethodState>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    fetch("/api/auth/methods", { credentials: "same-origin" })
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (!active) return;
        setMethods(
          data && typeof data.password === "boolean"
            ? { password: data.password, microsoft: Boolean(data.microsoft), emailOtp: typeof data.emailOtp?.configured === "boolean" ? { configured: data.emailOtp.configured } : undefined }
            : { password: true, microsoft: true },
        );
      })
      .catch(() => {
        if (active) setMethods({ password: true, microsoft: true });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  return { methods, loading };
}

function useOAuthProviders() {
  const [providers, setProviders] = useState<OAuthProviderMap>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    fetch("/api/auth/providers", { credentials: "same-origin" })
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (active) setProviders(data && typeof data === "object" ? data : null);
      })
      .catch(() => {
        if (active) setProviders(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);
  return { providers, loading };
}

function ErrorMessage({ value }: { value: string | null }) {
  if (!value) return null;
  return (
    <p
      role="alert"
      aria-live="polite"
      className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs leading-6 text-destructive"
    >
      {value}
    </p>
  );
}

function PasswordLogin({ onForgot }: { onForgot: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email, password }),
      });
      const body = await res.json().catch(() => null);
      if (res.ok && body?.ok) {
        window.location.assign(body.redirectTo ?? "/dashboard");
        return;
      }
      if (body?.error === "ACCOUNT_LOCKED") {
        setError(`أُقفل الحساب مؤقتاً. أعد المحاولة بعد ${Number(body?.lockoutMinutes) || 15} دقيقة.`);
      } else if (body?.error === "TOO_MANY_ATTEMPTS") {
        setError(`محاولات كثيرة من هذا الاتصال. أعد المحاولة بعد ${Number(body?.retryAfterMinutes) || 10} دقائق.`);
      } else if (body?.error === "DATABASE_UNAVAILABLE") {
        setError("قاعدة البيانات غير متاحة حالياً.");
      } else {
        setError("البريد الإلكتروني أو كلمة المرور غير صحيحة.");
      }
    } catch {
      setError("تعذّر الوصول إلى الخادم.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <div>
        <label htmlFor="hrb-email" className="mb-1.5 block text-sm font-medium">البريد الإلكتروني</label>
        <input id="hrb-email" name="email" type="email" dir="ltr" required autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/40" />
      </div>
      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label htmlFor="hrb-password" className="text-sm font-medium">كلمة المرور</label>
          <button type="button" onClick={onForgot} className="text-xs text-primary hover:underline">نسيت كلمة المرور؟</button>
        </div>
        <input id="hrb-password" name="password" type="password" dir="ltr" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/40" />
      </div>
      <ErrorMessage value={error} />
      <button type="submit" disabled={pending || !email.trim() || !password} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-60">
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
        {pending ? "جاري التحقق..." : "تسجيل الدخول"}
      </button>
    </form>
  );
}

function OtpLogin() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      if (!sent) {
        const res = await fetch("/api/auth/request-otp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ email }),
        });
        const body = await res.json().catch(() => null);
        if (!res.ok || !body?.success) {
          setError(body?.message || "تعذّر بدء الدخول بالبريد.");
          return;
        }
        setSent(true);
        return;
      }
      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email, code }),
      });
      const body = await res.json().catch(() => null);
      if (res.ok && body?.success) {
        window.location.assign(body.redirectTo ?? "/dashboard");
        return;
      }
      setError(body?.error || "رمز التحقق غير صحيح.");
    } catch {
      setError("تعذّر الوصول إلى الخادم.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <label htmlFor="subscriber-email" className="block text-sm font-medium">البريد الإلكتروني</label>
      <input id="subscriber-email" type="email" dir="ltr" required autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} disabled={sent || pending} className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none disabled:opacity-60" />
      {sent && <>
        <label htmlFor="subscriber-otp" className="block text-sm font-medium">رمز التحقق المرسل إلى البريد</label>
        <input id="subscriber-otp" type="text" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-center tracking-[0.35em]" />
      </>}
      <ErrorMessage value={error} />
      <button type="submit" disabled={pending || !email.trim() || (sent && code.length !== 6)} className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-primary/30 bg-primary/5 px-5 py-2.5 text-sm font-semibold text-primary disabled:opacity-60">
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
        {pending ? "جاري التحقق..." : sent ? "تحقق وادخل" : "أرسل رمز دخول حقيقي"}
      </button>
    </form>
  );
}

type SignupProps = {
  googleReady: boolean;
  microsoftReady: boolean;
  microsoftLoginUrl: string | null;
};

function Signup({ googleReady, microsoftReady, microsoftLoginUrl }: SignupProps) {
  const [ownerName, setOwnerName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const validBusinessName = businessName.trim().length >= 2;

  function startFederatedSignup(provider: "google" | "microsoft") {
    setError(null);
    if (!validBusinessName) {
      setError("أدخل اسم المنشأة أولاً، ثم اختر Google أو Microsoft.");
      return;
    }
    const base = provider === "google"
      ? "/api/auth/signup/oauth/google"
      : microsoftLoginUrl;
    if (!base) {
      setError(`${provider === "google" ? "Google" : "Microsoft"} غير جاهز حالياً على الخادم.`);
      return;
    }
    const url = new URL(base, window.location.origin);
    url.searchParams.set("intent", "signup");
    url.searchParams.set("businessName", businessName.trim());
    window.location.assign(`${url.pathname}${url.search}${url.hash}`);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (ownerName.trim().length < 2 || !validBusinessName) {
      setError("أدخل اسم المسؤول واسم المنشأة.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      if (!sent) {
        const res = await fetch("/api/auth/subscription/start", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ email }),
        });
        const body = await res.json().catch(() => null);
        if (!res.ok || !body?.success) {
          if (body?.error === "OTP_DELIVERY_FAILED") {
            setError("تعذّر إرسال البريد الحقيقي من الخادم. لم يُنشأ أي حساب.");
          } else if (body?.error === "OTP_RATE_LIMITED") {
            setError("انتظر 60 ثانية قبل طلب رمز جديد.");
          } else {
            setError(body?.message || "تعذّر بدء إنشاء الحساب.");
          }
          return;
        }
        setSent(true);
        return;
      }
      const res = await fetch("/api/auth/subscription/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email, code, ownerName, businessName }),
      });
      const body = await res.json().catch(() => null);
      if (res.ok && body?.success) {
        window.location.assign(body.redirectTo ?? "/subscriber");
        return;
      }
      if (body?.error === "INVALID_OR_EXPIRED_CODE") {
        setError("رمز التحقق غير صحيح أو انتهت صلاحيته.");
      } else if (body?.error === "ACCOUNT_ALREADY_EXISTS") {
        setError(body?.message || "الحساب موجود مسبقاً. استخدم تسجيل الدخول.");
      } else {
        setError(body?.message || "تعذّر إكمال إنشاء الحساب.");
      }
    } catch {
      setError("تعذّر الوصول إلى الخادم. لم يكتمل إنشاء الحساب.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <label htmlFor="signup-business" className="mb-1.5 block text-sm font-medium">اسم المنشأة</label>
        <input id="signup-business" required autoComplete="organization" value={businessName} onChange={e => setBusinessName(e.target.value)} disabled={sent || pending} className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm disabled:opacity-60" />
        <p className="mt-1.5 text-[11px] leading-5 text-muted-foreground">اسم المنشأة مطلوب لكل طرق التسجيل، ولا يُنشئ شيئاً قبل نجاح إثبات الهوية.</p>
      </div>

      {(googleReady || microsoftReady) && (
        <div className="grid gap-2 sm:grid-cols-2">
          {googleReady && (
            <button type="button" onClick={() => startFederatedSignup("google")} disabled={!validBusinessName || pending || sent} className="inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold disabled:opacity-50">
              <span className="font-bold">G</span>إنشاء حساب عبر Google
            </button>
          )}
          {microsoftReady && microsoftLoginUrl && (
            <button type="button" onClick={() => startFederatedSignup("microsoft")} disabled={!validBusinessName || pending || sent} className="inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold disabled:opacity-50">
              <ShieldCheck className="h-4 w-4 text-primary" />إنشاء حساب عبر Microsoft
            </button>
          )}
        </div>
      )}

      <div className="flex items-center gap-3">
        <span className="h-px flex-1 bg-border" />
        <span className="text-xs text-muted-foreground">أو التسجيل بالبريد</span>
        <span className="h-px flex-1 bg-border" />
      </div>

      <form onSubmit={submit} className="space-y-3" noValidate>
        <label htmlFor="signup-owner" className="block text-sm font-medium">اسم المسؤول</label>
        <input id="signup-owner" required autoComplete="name" value={ownerName} onChange={e => setOwnerName(e.target.value)} disabled={sent || pending} className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm disabled:opacity-60" />
        <label htmlFor="signup-email" className="block text-sm font-medium">البريد الإلكتروني</label>
        <input id="signup-email" type="email" dir="ltr" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} disabled={sent || pending} className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm disabled:opacity-60" />
        {sent && <>
          <label htmlFor="signup-code" className="block text-sm font-medium">رمز إنشاء الحساب</label>
          <input id="signup-code" type="text" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-center tracking-[0.35em]" />
          <p className="text-[11px] leading-5 text-muted-foreground">لا يُنشأ الحساب ولا المنشأة قبل نجاح تحقق البريد. الرمز صالح لخمس دقائق.</p>
        </>}
        <ErrorMessage value={error} />
        <button type="submit" disabled={pending || !email.trim() || !ownerName.trim() || !validBusinessName || (sent && code.length !== 6)} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-60">
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
          {pending ? "جاري التنفيذ..." : sent ? "تحقق وأنشئ الحساب" : "أرسل رمز إنشاء الحساب"}
        </button>
      </form>
      <p className="text-center text-[11px] leading-5 text-muted-foreground">التسجيل الجديد لا يتحول إلى تسجيل دخول تلقائي لحساب قديم. إذا كانت الهوية موجودة فسنطلب منك الانتقال إلى تبويب تسجيل الدخول.</p>
    </div>
  );
}

function ForgotPassword({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (sent && (newPassword.length < 12 || newPassword !== confirm)) {
      setError(newPassword.length < 12 ? "كلمة المرور يجب أن تكون 12 حرفاً على الأقل." : "تأكيد كلمة المرور غير مطابق.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      if (!sent) {
        const res = await fetch("/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ email }),
        });
        const body = await res.json().catch(() => null);
        if (!res.ok || !body?.success) {
          setError("تعذّر بدء استعادة كلمة المرور.");
          return;
        }
        setSent(true);
        return;
      }
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email, code, newPassword }),
      });
      const body = await res.json().catch(() => null);
      if (res.ok && body?.ok) {
        window.location.assign(body.redirectTo ?? "/dashboard");
        return;
      }
      if (body?.error === "INVALID_OR_EXPIRED_CODE") {
        setError("رمز الاستعادة غير صحيح أو انتهت صلاحيته.");
      } else if (body?.error === "PASSWORD_TOO_SHORT") {
        setError("كلمة المرور الجديدة أقصر من الحد المطلوب.");
      } else {
        setError("تعذّر إعادة تعيين كلمة المرور.");
      }
    } catch {
      setError("تعذّر الوصول إلى الخادم.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3" noValidate>
      <label htmlFor="reset-email" className="block text-sm font-medium">البريد الإلكتروني</label>
      <input id="reset-email" type="email" dir="ltr" required autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} disabled={sent || pending} className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm disabled:opacity-60" />
      {sent && <>
        <label htmlFor="reset-code" className="block text-sm font-medium">رمز الاستعادة</label>
        <input id="reset-code" type="text" inputMode="numeric" maxLength={6} autoComplete="one-time-code" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-center tracking-[0.35em]" />
        <label htmlFor="reset-password" className="block text-sm font-medium">كلمة المرور الجديدة</label>
        <input id="reset-password" type="password" dir="ltr" autoComplete="new-password" value={newPassword} onChange={e => setNewPassword(e.target.value)} className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm" />
        <label htmlFor="reset-confirm" className="block text-sm font-medium">تأكيد كلمة المرور</label>
        <input id="reset-confirm" type="password" dir="ltr" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm" />
        <p className="text-[11px] leading-5 text-muted-foreground">إذا كان الحساب فعّالاً سيصل رمز إلى بريده؛ لا تكشف الشاشة ما إذا كان البريد مسجلاً.</p>
      </>}
      <ErrorMessage value={error} />
      <button type="submit" disabled={pending || !email.trim() || (sent && (code.length !== 6 || newPassword.length < 12 || !confirm))} className="w-full rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-60">
        {pending ? "جاري التنفيذ..." : sent ? "تعيين كلمة المرور والدخول" : "إرسال رمز الاستعادة"}
      </button>
      <button type="button" onClick={onBack} className="w-full text-center text-xs text-muted-foreground hover:text-primary">العودة إلى تسجيل الدخول</button>
    </form>
  );
}

export default function LoginPage() {
  const nativeShell = isNativeShell();
  const callbackError = useCallbackError();
  const { methods, loading: methodsLoading } = useAuthMethods();
  const { providers, loading: providersLoading } = useOAuthProviders();
  const login = trpc.msOAuth.getLoginUrl.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });
  const [loginMethod, setLoginMethod] = useState<"password" | "otp" | null>(null);
  const [mode, setMode] = useState<EntryMode>(() => {
    const requested = new URLSearchParams(window.location.search).get("mode");
    return requested === "signup" ? "signup" : requested === "forgot" ? "forgot" : "login";
  });

  const googleReady = !nativeShell && providers?.google?.configured === true;
  const microsoftReady = !nativeShell && Boolean(login.data?.enabled && login.data?.url);
  const passwordAvailable = methods?.password !== false;
  const autoRedirect = microsoftReady && !passwordAvailable && !googleReady && mode === "login" && !callbackError;

  useEffect(() => {
    if (autoRedirect && login.data?.url) window.location.replace(login.data.url);
  }, [autoRedirect, login.data?.url]);

  if (autoRedirect) {
    return (
      <main className="flex min-h-screen items-center justify-center" dir="rtl">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </main>
    );
  }

  const microsoftReason = login.data?.reason
    ? MICROSOFT_REASON_EXPLANATIONS[login.data.reason]
    : null;
  const callbackMessage = callbackError
    ? CALLBACK_ERROR_EXPLANATIONS[callbackError] ?? "لم تكتمل العملية عبر مزود الدخول. لم يُنشأ حساب أو جلسة غير موثقة."
    : null;

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10" dir="rtl">
      <section className="w-full max-w-lg rounded-3xl border bg-card p-6 shadow-xl sm:p-8">
        <div className="text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10">
            {mode === "signup" ? <Building2 className="h-7 w-7 text-primary" /> : <LogIn className="h-7 w-7 text-primary" />}
          </div>
          <h1 className="text-2xl font-bold">
            {mode === "signup" ? "إنشاء حساب HRB جديد" : mode === "forgot" ? "استعادة كلمة المرور" : "تسجيل الدخول إلى HRB"}
          </h1>
          <p className="mt-2 text-xs leading-6 text-muted-foreground">
            {mode === "signup"
              ? "التسجيل الجديد منفصل عن الدخول: Google أو Microsoft أو بريد موثّق، وكلها تنتهي في حساب HRB واحد فقط."
              : mode === "forgot"
                ? "استعادة آمنة برمز البريد ثم تعيين اعتماد جديد."
                : "اختر طريقة واحدة للدخول إلى حساب موجود."}
          </p>
        </div>

        {mode !== "forgot" && (
          <div className="mt-6 grid grid-cols-2 rounded-2xl border bg-muted/30 p-1">
            <button type="button" onClick={() => setMode("login")} className={`rounded-xl px-3 py-2.5 text-sm font-semibold ${mode === "login" ? "bg-background text-primary shadow-sm" : "text-muted-foreground"}`}>تسجيل دخول</button>
            <button type="button" onClick={() => setMode("signup")} className={`rounded-xl px-3 py-2.5 text-sm font-semibold ${mode === "signup" ? "bg-background text-primary shadow-sm" : "text-muted-foreground"}`}>حساب جديد</button>
          </div>
        )}

        {nativeShell && (
          <div role="status" className="mt-5 rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs leading-6 text-muted-foreground">
            داخل تطبيق iPhone، تسجيل الدخول المباشر متاح بالبريد وكلمة المرور أو رمز البريد.
            Google وMicrosoft يبقيان معطّلين داخل النسخة الأصلية حتى اعتماد Universal Link
            وعودة OAuth الموقعة؛ ولا يتم تحويل المستخدم إلى WebView خارجي غير موثوق.
          </div>
        )}

        {callbackMessage && (
          <div role="alert" aria-live="polite" className="mt-5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs leading-6 text-amber-700">
            <AlertTriangle className="ml-1 inline h-4 w-4" />{callbackMessage}
          </div>
        )}

        {methods?.emailOtp?.configured === false && (
          <div role="status" className="mt-5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs leading-6 text-amber-700">
            إرسال رموز البريد غير مهيأ حاليًا. تسجيل الحساب بالبريد واستعادة كلمة المرور يحتاجان إعداد البريد من إدارة المنصة. يمكنك استخدام كلمة المرور أو مزود دخول متاح لحسابك.
          </div>
        )}

        {mode === "signup" && (
          <div className="mt-6">
            <Signup
              googleReady={googleReady}
              microsoftReady={microsoftReady}
              microsoftLoginUrl={login.data?.url ?? null}
            />
          </div>
        )}
        {mode === "forgot" && (
          <div className="mt-6">
            <ForgotPassword onBack={() => setMode("login")} />
          </div>
        )}

        {mode === "login" && (
          <div className="mt-6 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-foreground">اختر طريقة الدخول</h2>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                اختر طريقة واحدة فقط. لن تظهر الحقول الأخرى أثناء استخدامها.
              </p>
            </div>

            {!loginMethod ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {googleReady && (
                  <a href="/api/auth/oauth/google" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold">
                    <span className="font-bold">G</span>الدخول عبر حساب Google
                  </a>
                )}
                {!googleReady && (
                  <div className="rounded-xl border px-4 py-3 text-sm">
                    <button type="button" disabled className="font-semibold opacity-60">الدخول عبر حساب Google</button>
                    <p role="status" className="mt-1 text-xs text-muted-foreground">
                      {providersLoading ? "جارٍ التحقق من Google…" : "دخول Google غير متاح الآن؛ يلزم إكمال إعداد الربط لدى إدارة المنصة. اختر طريقة دخول أخرى."}
                    </p>
                  </div>
                )}
                {microsoftReady && login.data?.url && (
                  <a href={login.data.url} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold">
                    <ShieldCheck className="h-4 w-4 text-primary" />الدخول عبر حساب Microsoft
                  </a>
                )}
                {passwordAvailable && (
                  <button type="button" onClick={() => setLoginMethod("password")} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold">
                    <KeyRound className="h-4 w-4 text-primary" />البريد وكلمة المرور
                  </button>
                )}
                <button type="button" onClick={() => setLoginMethod("otp")} disabled={methods?.emailOtp?.configured === false} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold">
                  <Mail className="h-4 w-4 text-primary" />أرسل رمز دخول حقيقي
                </button>
              </div>
            ) : (
              <div className="rounded-2xl border bg-muted/20 p-4">
                {loginMethod === "password" ? <PasswordLogin onForgot={() => setMode("forgot")} /> : <OtpLogin />}
                <button type="button" onClick={() => setLoginMethod(null)} className="mt-4 w-full text-center text-xs font-semibold text-primary hover:underline">
                  اختيار طريقة أخرى
                </button>
              </div>
            )}

            {!methodsLoading && !providersLoading && !microsoftReady && !googleReady && !passwordAvailable && (
              <button type="button" onClick={() => login.refetch()} disabled={login.isFetching} className="inline-flex w-full items-center justify-center gap-2 rounded-xl border px-5 py-2.5 text-sm font-semibold">
                <RefreshCw className={login.isFetching ? "h-4 w-4 animate-spin" : "h-4 w-4"} />إعادة التحقق من طرق الدخول
              </button>
            )}
          </div>
        )}

        <a href="/" className="mt-6 block text-center text-sm text-muted-foreground hover:text-primary">العودة إلى الصفحة الرئيسية</a>
      </section>
    </main>
  );
}
