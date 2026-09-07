import { trpc } from "@/lib/trpc";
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

type MethodState = { password: boolean; microsoft: boolean } | null;
type OAuthProviderMap = {
  google?: { configured: boolean; status?: string };
  microsoft?: { configured: boolean; status?: string };
} | null;
type EntryMode = "login" | "signup" | "forgot";

function useCallbackError(): string | null {
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const value = params.get("auth_error") ?? params.get("error");
    if (value) setCode(value);
  }, []);
  return code;
}

function useAuthMethods(): { methods: MethodState; loading: boolean } {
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
            ? { password: data.password, microsoft: Boolean(data.microsoft) }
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

function useOAuthProviders(): { providers: OAuthProviderMap; loading: boolean } {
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

function ErrorMessage({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <p
      role="alert"
      aria-live="polite"
      className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs leading-6 text-destructive"
    >
      {children}
    </p>
  );
}

function OwnerPasswordForm({ onForgot }: { onForgot: () => void }) {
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
      switch (body?.error) {
        case "ACCOUNT_LOCKED":
          setError(
            `أُقفل الحساب مؤقتاً بعد محاولات فاشلة متكررة. أعد المحاولة بعد ${Number(body?.lockoutMinutes) || 15} دقيقة.`,
          );
          break;
        case "TOO_MANY_ATTEMPTS":
          setError(
            `عدد كبير من المحاولات من هذا الاتصال. أعد المحاولة بعد ${Number(body?.retryAfterMinutes) || 10} دقائق.`,
          );
          break;
        case "DATABASE_UNAVAILABLE":
          setError("قاعدة البيانات غير متاحة حالياً، ولذلك لا يمكن التحقق من الاعتماد.");
          break;
        default:
          setError("البريد الإلكتروني أو كلمة المرور غير صحيحة.");
      }
    } catch {
      setError("تعذّر الوصول إلى الخادم. تحقّق من الاتصال ثم أعد المحاولة.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 text-right" noValidate>
      <div>
        <label htmlFor="hrb-email" className="mb-1.5 block text-sm font-medium text-foreground">
          البريد الإلكتروني
        </label>
        <input
          id="hrb-email"
          name="email"
          type="email"
          dir="ltr"
          required
          autoComplete="username"
          inputMode="email"
          value={email}
          onChange={event => setEmail(event.target.value)}
          className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/40"
          placeholder="name@company.com"
        />
      </div>
      <div>
        <div className="mb-1.5 flex items-center justify-between gap-3">
          <label htmlFor="hrb-password" className="block text-sm font-medium text-foreground">
            كلمة المرور
          </label>
          <button type="button" onClick={onForgot} className="text-xs text-primary hover:underline">
            نسيت كلمة المرور؟
          </button>
        </div>
        <input
          id="hrb-password"
          name="password"
          type="password"
          dir="ltr"
          required
          autoComplete="current-password"
          value={password}
          onChange={event => setPassword(event.target.value)}
          className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/40"
        />
      </div>
      <ErrorMessage>{error}</ErrorMessage>
      <button
        type="submit"
        disabled={pending || email.trim() === "" || password === ""}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-60"
      >
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
        {pending ? "جاري التحقق..." : "تسجيل الدخول"}
      </button>
    </form>
  );
}

function SubscriberOtpForm() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function requestCode(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.success) {
        setError(body?.message || "تعذّر بدء التحقق بالبريد.");
        return;
      }
      setSent(true);
    } catch {
      setError("تعذّر الوصول إلى الخادم.");
    } finally {
      setPending(false);
    }
  }

  async function verifyCode(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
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
    <form onSubmit={sent ? verifyCode : requestCode} className="space-y-3 text-right" noValidate>
      <label htmlFor="subscriber-email" className="block text-sm font-medium text-foreground">
        البريد الإلكتروني
      </label>
      <input
        id="subscriber-email"
        type="email"
        dir="ltr"
        required
        autoComplete="username"
        value={email}
        onChange={event => setEmail(event.target.value)}
        disabled={sent || pending}
        className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60"
        placeholder="name@company.com"
      />
      {sent && (
        <>
          <label htmlFor="subscriber-otp" className="block text-sm font-medium text-foreground">
            رمز التحقق المرسل إلى البريد
          </label>
          <input
            id="subscriber-otp"
            type="text"
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            required
            autoComplete="one-time-code"
            value={code}
            onChange={event => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-center text-sm tracking-[0.35em] outline-none focus:ring-2 focus:ring-primary/40"
          />
          <p className="text-[11px] leading-5 text-muted-foreground">
            لأسباب الخصوصية تظهر نفس الرسالة سواء كان البريد مسجلاً أم لا.
          </p>
        </>
      )}
      <ErrorMessage>{error}</ErrorMessage>
      <button
        type="submit"
        disabled={pending || email.trim() === "" || (sent && code.length !== 6)}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-primary/30 bg-primary/5 px-5 py-2.5 text-sm font-semibold text-primary disabled:opacity-60"
      >
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
        {pending ? "جاري التحقق..." : sent ? "تحقق وادخل" : "أرسل رمز دخول حقيقي"}
      </button>
    </form>
  );
}

function SignupForm() {
  const [ownerName, setOwnerName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (ownerName.trim().length < 2 || businessName.trim().length < 2) {
      setError("أدخل اسم المسؤول واسم المنشأة قبل إرسال رمز التحقق.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/subscription/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.success) {
        if (body?.error === "OTP_RATE_LIMITED") {
          setError("تم طلب رمز قبل أقل من دقيقة. انتظر قليلاً ثم أعد المحاولة.");
        } else if (body?.error === "OTP_DELIVERY_FAILED") {
          setError("تعذّر إرسال البريد الحقيقي من الخادم. لم يُنشأ أي حساب.");
        } else {
          setError(body?.message || "تعذّر بدء إنشاء الحساب.");
        }
        return;
      }
      setSent(true);
    } catch {
      setError("تعذّر الوصول إلى الخادم. لم يُنشأ أي حساب.");
    } finally {
      setPending(false);
    }
  }

  async function verify(event: React.FormEvent) {
    event.preventDefault();
    if (pending || code.length !== 6) return;
    setPending(true);
    setError(null);
    try {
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
      switch (body?.error) {
        case "INVALID_OR_EXPIRED_CODE":
          setError("رمز التحقق غير صحيح أو انتهت صلاحيته.");
          break;
        case "ACCOUNT_IDENTITY_NOT_UNIQUE":
        case "ACCOUNT_TENANT_MEMBERSHIP_REQUIRED":
          setError("تعذّر إنشاء الحساب لأن هوية الحساب تحتاج مراجعة إدارية.");
          break;
        case "SUBSCRIPTION_REACTIVATION_REQUIRED":
          setError(body?.message || "الحساب موجود مسبقاً. استخدم تسجيل الدخول لإدارة اشتراكه.");
          break;
        default:
          setError(body?.message || "تعذّر إكمال إنشاء الحساب.");
      }
    } catch {
      setError("تعذّر الوصول إلى الخادم. لم يكتمل إنشاء الحساب.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={sent ? verify : start} className="space-y-3 text-right" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="signup-owner" className="mb-1.5 block text-sm font-medium text-foreground">
            اسم المسؤول
          </label>
          <input
            id="signup-owner"
            value={ownerName}
            onChange={event => setOwnerName(event.target.value)}
            disabled={sent || pending}
            autoComplete="name"
            required
            className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60"
          />
        </div>
        <div>
          <label htmlFor="signup-business" className="mb-1.5 block text-sm font-medium text-foreground">
            اسم المنشأة
          </label>
          <input
            id="signup-business"
            value={businessName}
            onChange={event => setBusinessName(event.target.value)}
            disabled={sent || pending}
            autoComplete="organization"
            required
            className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60"
          />
        </div>
      </div>
      <div>
        <label htmlFor="signup-email" className="mb-1.5 block text-sm font-medium text-foreground">
          البريد الإلكتروني
        </label>
        <input
          id="signup-email"
          type="email"
          dir="ltr"
          value={email}
          onChange={event => setEmail(event.target.value)}
          disabled={sent || pending}
          autoComplete="email"
          required
          className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60"
          placeholder="name@company.com"
        />
      </div>
      {sent && (
        <div>
          <label htmlFor="signup-code" className="mb-1.5 block text-sm font-medium text-foreground">
            رمز إنشاء الحساب
          </label>
          <input
            id="signup-code"
            type="text"
            inputMode="numeric"
            pattern="[0-9]{6}"
            maxLength={6}
            autoComplete="one-time-code"
            value={code}
            onChange={event => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            required
            className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-center text-sm tracking-[0.35em] outline-none focus:ring-2 focus:ring-primary/40"
          />
          <p className="mt-2 text-[11px] leading-5 text-muted-foreground">
            الحساب والمنشأة لا يُنشآن قبل نجاح هذا التحقق. الرمز صالح لخمس دقائق.
          </p>
        </div>
      )}
      <ErrorMessage>{error}</ErrorMessage>
      <button
        type="submit"
        disabled={pending || !email.trim() || !ownerName.trim() || !businessName.trim() || (sent && code.length !== 6)}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-60"
      >
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
        {pending ? "جاري التنفيذ..." : sent ? "تحقق وأنشئ الحساب" : "أرسل رمز إنشاء الحساب"}
      </button>
      <p className="text-center text-[11px] leading-5 text-muted-foreground">
        بعد التحقق يصبح البريد هو هوية الحساب. ويمكنك لاحقاً الدخول بالبريد، أو Google، أو Microsoft عندما يطابق المزود البريد نفسه.
      </p>
    </form>
  );
}

function ForgotPasswordForm({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function requestReset(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ email }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.success) {
        setError(body?.error || "تعذّر بدء استعادة كلمة المرور.");
        return;
      }
      setSent(true);
    } catch {
      setError("تعذّر الوصول إلى الخادم.");
    } finally {
      setPending(false);
    }
  }

  async function reset(event: React.FormEvent) {
    event.preventDefault();
    if (newPassword.length < 12) {
      setError("كلمة المرور الجديدة يجب أن تكون 12 حرفاً على الأقل.");
      return;
    }
    if (newPassword !== confirm) {
      setError("تأكيد كلمة المرور لا يطابق كلمة المرور الجديدة.");
      return;
    }
    setPending(true);
    setError(null);
    try {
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
      setError(
        body?.error === "INVALID_OR_EXPIRED_CODE"
          ? "رمز الاستعادة غير صحيح أو انتهت صلاحيته."
          : body?.error === "PASSWORD_TOO_SHORT"
            ? "كلمة المرور الجديدة أقصر من الحد المطلوب."
            : "تعذّر إعادة تعيين كلمة المرور.",
      );
    } catch {
      setError("تعذّر الوصول إلى الخادم.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={sent ? reset : requestReset} className="space-y-3 text-right" noValidate>
      <label htmlFor="reset-email" className="block text-sm font-medium text-foreground">
        البريد الإلكتروني
      </label>
      <input
        id="reset-email"
        type="email"
        dir="ltr"
        autoComplete="username"
        value={email}
        onChange={event => setEmail(event.target.value)}
        disabled={sent || pending}
        required
        className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60"
      />
      {sent && (
        <>
          <label htmlFor="reset-code" className="block text-sm font-medium text-foreground">
            رمز الاستعادة
          </label>
          <input
            id="reset-code"
            type="text"
            inputMode="numeric"
            maxLength={6}
            autoComplete="one-time-code"
            value={code}
            onChange={event => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-center text-sm tracking-[0.35em] outline-none focus:ring-2 focus:ring-primary/40"
          />
          <label htmlFor="reset-password" className="block text-sm font-medium text-foreground">
            كلمة المرور الجديدة
          </label>
          <input
            id="reset-password"
            type="password"
            dir="ltr"
            autoComplete="new-password"
            value={newPassword}
            onChange={event => setNewPassword(event.target.value)}
            className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/40"
          />
          <label htmlFor="reset-confirm" className="block text-sm font-medium text-foreground">
            تأكيد كلمة المرور
          </label>
          <input
            id="reset-confirm"
            type="password"
            dir="ltr"
            autoComplete="new-password"
            value={confirm}
            onChange={event => setConfirm(event.target.value)}
            className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/40"
          />
          <p className="text-[11px] leading-5 text-muted-foreground">
            إذا كان الحساب فعّالاً سيصل رمز إلى بريده؛ لا تكشف هذه الشاشة ما إذا كان البريد مسجلاً.
          </p>
        </>
      )}
      <ErrorMessage>{error}</ErrorMessage>
      <button
        type="submit"
        disabled={pending || !email.trim() || (sent && (code.length !== 6 || newPassword.length < 12 || !confirm))}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-60"
      >
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
        {pending ? "جاري التنفيذ..." : sent ? "تعيين كلمة المرور والدخول" : "إرسال رمز الاستعادة"}
      </button>
      <button type="button" onClick={onBack} className="w-full text-center text-xs text-muted-foreground hover:text-primary">
        العودة إلى تسجيل الدخول
      </button>
    </form>
  );
}

export default function LoginPage() {
  const callbackError = useCallbackError();
  const { methods, loading: methodsLoading } = useAuthMethods();
  const { providers, loading: providersLoading } = useOAuthProviders();
  const login = trpc.msOAuth.getLoginUrl.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });
  const [mode, setMode] = useState<EntryMode>(() => {
    const requested = new URLSearchParams(window.location.search).get("mode");
    return requested === "signup" ? "signup" : "login";
  });

  const googleReady = providers?.google?.configured === true;
  const microsoftReady = Boolean(login.data?.enabled && login.data?.url) && !callbackError;
  const passwordAvailable = methods?.password !== false;
  const autoRedirect = microsoftReady && !passwordAvailable && !googleReady && mode === "login";

  useEffect(() => {
    if (!autoRedirect || !login.data?.url) return;
    window.location.replace(login.data.url);
  }, [autoRedirect, login.data?.url]);

  const transitioning = autoRedirect || (methodsLoading && providersLoading && login.isLoading);
  if (transitioning) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-6" dir="rtl">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </main>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10" dir="rtl">
      <section className="w-full max-w-lg rounded-3xl border bg-card p-6 shadow-xl sm:p-8">
        <div className="text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10">
            {mode === "signup" ? <Building2 className="h-7 w-7 text-primary" /> : <LogIn className="h-7 w-7 text-primary" />}
          </div>
          <h1 className="text-2xl font-bold text-foreground">
            {mode === "signup" ? "إنشاء حساب HRB جديد" : mode === "forgot" ? "استعادة كلمة المرور" : "تسجيل الدخول إلى HRB"}
          </h1>
          <p className="mt-2 text-xs leading-6 text-muted-foreground">
            {mode === "signup"
              ? "التسجيل الجديد منفصل عن الدخول، ولا يُنشأ الحساب قبل تحقق البريد الحقيقي."
              : mode === "forgot"
                ? "استعادة آمنة برمز بريد ثم تعيين اعتماد جديد."
                : "اختر طريقة واحدة للدخول إلى حساب موجود."}
          </p>
        </div>

        {mode !== "forgot" && (
          <div className="mt-6 grid grid-cols-2 rounded-2xl border bg-muted/30 p-1">
            <button
              type="button"
              onClick={() => setMode("login")}
              className={`rounded-xl px-3 py-2.5 text-sm font-semibold ${mode === "login" ? "bg-background text-primary shadow-sm" : "text-muted-foreground"}`}
            >
              تسجيل دخول
            </button>
            <button
              type="button"
              onClick={() => setMode("signup")}
              className={`rounded-xl px-3 py-2.5 text-sm font-semibold ${mode === "signup" ? "bg-background text-primary shadow-sm" : "text-muted-foreground"}`}
            >
              حساب جديد
            </button>
          </div>
        )}

        {callbackError && mode === "login" && (
          <div className="mt-5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs leading-6 text-amber-700">
            <AlertTriangle className="ml-1 inline h-4 w-4" />
            لم تكتمل محاولة الدخول عبر المزود. لم تُنشأ جلسة غير موثقة؛ استخدم طريقة أخرى أو أعد المحاولة.
          </div>
        )}

        {mode === "signup" && <div className="mt-6"><SignupForm /></div>}

        {mode === "forgot" && <div className="mt-6"><ForgotPasswordForm onBack={() => setMode("login")} /></div>}

        {mode === "login" && (
          <>
            {(googleReady || microsoftReady) && (
              <div className="mt-6 grid gap-2 sm:grid-cols-2">
                {googleReady && (
                  <a
                    href="/api/auth/oauth/google"
                    className="inline-flex items-center justify-center gap-2 rounded-xl border bg-background px-4 py-2.5 text-sm font-semibold hover:bg-muted"
                  >
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full border text-xs font-bold" dir="ltr">G</span>
                    الدخول عبر حساب Google
                  </a>
                )}
                {microsoftReady && login.data?.url && (
                  <a
                    href={login.data.url}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border bg-background px-4 py-2.5 text-sm font-semibold hover:bg-muted"
                  >
                    <ShieldCheck className="h-4 w-4 text-primary" />
                    الدخول عبر حساب Microsoft
                  </a>
                )}
              </div>
            )}

            {!microsoftReady && !login.isLoading && (
              <div className="mt-4 rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-xs leading-6 text-muted-foreground">
                Microsoft غير جاهز حالياً{login.data?.blockers?.length ? `: ${login.data.blockers.join(", ")}` : "."}
                {login.error ? " تعذّر فحص الخدمة، لكن طرق البريد ما زالت متاحة." : ""}
              </div>
            )}

            {!googleReady && !providersLoading && (
              <p className="mt-2 text-center text-[11px] leading-5 text-muted-foreground">
                يظهر Google تلقائياً عند اكتمال GOOGLE_CLIENT_ID وGOOGLE_CLIENT_SECRET على الخادم.
              </p>
            )}

            {passwordAvailable && (
              <>
                <div className="my-5 flex items-center gap-3">
                  <span className="h-px flex-1 bg-border" />
                  <span className="text-xs text-muted-foreground">البريد وكلمة المرور</span>
                  <span className="h-px flex-1 bg-border" />
                </div>
                <OwnerPasswordForm onForgot={() => setMode("forgot")} />
              </>
            )}

            <div className="my-5 flex items-center gap-3">
              <span className="h-px flex-1 bg-border" />
              <span className="text-xs text-muted-foreground">أو الدخول برمز البريد</span>
              <span className="h-px flex-1 bg-border" />
            </div>
            <SubscriberOtpForm />

            {!passwordAvailable && !microsoftReady && !googleReady && (
              <button
                type="button"
                onClick={() => login.refetch()}
                disabled={login.isFetching}
                className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl border px-5 py-2.5 text-sm font-semibold"
              >
                <RefreshCw className={`h-4 w-4 ${login.isFetching ? "animate-spin" : ""}`} />
                إعادة التحقق من طرق الدخول
              </button>
            )}
          </>
        )}

        <a href="/" className="mt-6 block text-center text-sm text-muted-foreground hover:text-primary">
          العودة إلى الصفحة الرئيسية
        </a>
      </section>
    </main>
  );
}
