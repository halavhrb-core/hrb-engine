import { trpc } from "@/lib/trpc";
import { AlertTriangle, KeyRound, Loader2, LogIn, RefreshCw, ShieldOff, Settings } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "wouter";

/**
 * Human-readable explanations for the blocker codes emitted by the Microsoft
 * provider policy validator. Codes are stable identifiers, never secrets, so
 * showing them alongside an explanation turns a dead end into an actionable
 * next step for the operator.
 */
const BLOCKER_EXPLANATIONS: Record<string, string> = {
  MISSING_CONFIGURATION: "لم يُسجَّل إعداد Microsoft لهذا المستأجر بعد.",
  INVALID_CLIENT_ID: "معرّف التطبيق (Client ID) غير صالح كصيغة UUID.",
  INVALID_TENANT_ID: "معرّف المستأجر (Tenant ID) غير صالح كصيغة UUID.",
  INVALID_REDIRECT_URI: "مسار العودة المسجّل لا يطابق المسار القانوني للمنصة.",
  NO_ACCOUNT_TYPES_ENABLED: "لم يُفعَّل أي نوع من حسابات Microsoft.",
  MISSING_SCOPE_OPENID: "النطاق openid مفقود من الإعداد.",
  MISSING_SCOPE_PROFILE: "النطاق profile مفقود من الإعداد.",
  MISSING_SCOPE_EMAIL: "النطاق email مفقود من الإعداد.",
  MISSING_MICROSOFT_CLIENT_SECRET: "سر التطبيق غير موجود في بيئة الخادم.",
};

type Presentation = {
  icon: typeof LogIn;
  tone: string;
  heading: string;
  body: string;
};

function presentFor(reason: string | undefined, fallbackMessage: string | null | undefined): Presentation {
  switch (reason) {
    case "provider_store_unavailable":
      return {
        icon: AlertTriangle,
        tone: "text-amber-500",
        heading: "تعذّر التحقق من خدمة الدخول",
        body: "مخزن الإعدادات غير متاح حالياً، ولذلك لا يمكن تأكيد جاهزية الدخول عبر Microsoft.",
      };
    case "configuration_incomplete":
      return {
        icon: Settings,
        tone: "text-amber-500",
        heading: "إعداد Microsoft غير مكتمل",
        body: fallbackMessage ?? "إعداد تسجيل الدخول عبر Microsoft غير مكتمل، ولذلك أُوقف هذا المسار حتى استكماله.",
      };
    case "provider_disabled":
      return {
        icon: ShieldOff,
        tone: "text-muted-foreground",
        heading: "الدخول عبر Microsoft معطّل",
        body: fallbackMessage ?? "إعداد Microsoft مكتمل لكنه معطّل حالياً بقرار إداري.",
      };
    default:
      return {
        icon: LogIn,
        tone: "text-primary",
        heading: "الدخول عبر Microsoft غير متاح",
        body: fallbackMessage ?? "تعذّر تحديد حالة خدمة Microsoft.",
      };
  }
}

/**
 * Reads a non-sensitive failure code appended by the OAuth callback when a
 * sign-in attempt could not be completed. Showing it prevents the silent loop
 * where a user is bounced back with no explanation.
 */
function useCallbackError(): string | null {
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get("error");
    if (value) setCode(value);
  }, []);
  return code;
}

type MethodState = { password: boolean; microsoft: boolean } | null;

/**
 * Which sign-in paths the server can actually honour right now.
 *
 * Asked over plain fetch rather than tRPC because this page must render while
 * the user is anonymous, and it must survive the server being partly degraded:
 * a failure here has to leave the password form reachable rather than blank the
 * screen. Previously this page consulted only msOAuth.getLoginUrl, so when the
 * Entra secret was rejected the owner was shown a retry button and no way in at
 * all — the outage the owner photographed.
 */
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
        // Assume the form is worth showing: an unusable form costs one failed
        // attempt, while hiding it can lock the owner out entirely.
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

function OwnerPasswordForm() {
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
      if (res.ok) {
        const data = await res.json().catch(() => null);
        // Full reload rather than client-side navigation: the session cookie
        // must be picked up by the very first authenticated request, and a soft
        // route change would reuse the anonymous tRPC cache.
        window.location.assign(data?.redirectTo ?? "/dashboard");
        return;
      }
      const body = await res.json().catch(() => null);
      switch (body?.error) {
        case "ACCOUNT_LOCKED": {
          const minutes = Number(body?.lockoutMinutes) || 15;
          setError(`أُقفل الحساب مؤقتاً بعد محاولات فاشلة متكرّرة. أعد المحاولة بعد ${minutes} دقيقة.`);
          break;
        }
        case "TOO_MANY_ATTEMPTS": {
          const minutes = Number(body?.retryAfterMinutes) || 10;
          setError(`عدد كبير من المحاولات من هذا الاتصال. أعد المحاولة بعد ${minutes} دقيقة.`);
          break;
        }
        case "DATABASE_UNAVAILABLE":
          setError("قاعدة البيانات غير متاحة حالياً، ولذلك لا يمكن التحقق من الاعتماد. لم تُفقد أي بيانات.");
          break;
        default:
          // One message for a wrong password and for an address that has no
          // account. Distinguishing them would confirm which addresses exist.
          setError("البريد الإلكتروني أو كلمة المرور غير صحيحة.");
      }
    } catch {
      setError("تعذّر الوصول إلى الخادم. تحقّق من الاتصال ثم أعد المحاولة.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-6 space-y-3 text-right" noValidate>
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
          className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary/40"
          placeholder="owner@hrb.it.com"
        />
      </div>

      <div>
        <label htmlFor="hrb-password" className="mb-1.5 block text-sm font-medium text-foreground">
          كلمة المرور
        </label>
        <input
          id="hrb-password"
          name="password"
          type="password"
          dir="ltr"
          required
          autoComplete="current-password"
          value={password}
          onChange={event => setPassword(event.target.value)}
          className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary/40"
        />
      </div>

      {error && (
        <p role="alert" aria-live="polite" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs leading-6 text-destructive">
          {error}
        </p>
      )}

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
        setError(body?.error || body?.message || "تعذّر إرسال رمز التحقق.");
        return;
      }
      setSent(true);
    } catch {
      setError("تعذّر الوصول إلى الخادم. تحقّق من الاتصال ثم أعد المحاولة.");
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
      setError("تعذّر الوصول إلى الخادم. تحقّق من الاتصال ثم أعد المحاولة.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={sent ? verifyCode : requestCode} className="mt-6 space-y-3 text-right" noValidate>
      <label htmlFor="subscriber-email" className="mb-1.5 block text-sm font-medium text-foreground">
        بريد المشترك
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
        className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60"
        placeholder="subscriber@example.com"
      />
      {sent && (
        <>
          <label htmlFor="subscriber-otp" className="mb-1.5 block text-sm font-medium text-foreground">
            رمز التحقق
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
            className="w-full rounded-xl border bg-background px-3.5 py-2.5 text-center text-sm tracking-[0.35em] text-foreground outline-none focus:ring-2 focus:ring-primary/40"
          />
        </>
      )}
      {error && <p role="alert" aria-live="polite" className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs leading-6 text-destructive">{error}</p>}
      <button type="submit" disabled={pending || email.trim() === "" || (sent && code.length !== 6)} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-60">
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
        {pending ? "جاري التحقق..." : sent ? "تحقق من الرمز" : "إرسال رمز الدخول"}
      </button>
    </form>
  );
}

export default function LoginPage() {
  const callbackError = useCallbackError();
  const { methods, loading: methodsLoading } = useAuthMethods();
  const login = trpc.msOAuth.getLoginUrl.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });

  const microsoftReady = Boolean(login.data?.enabled && login.data?.url) && !callbackError;
  const passwordAvailable = methods?.password !== false;

  // The old page auto-redirected to Microsoft the moment it was ready, which
  // removed any chance to choose the owner recovery path. Auto-redirect is kept
  // only when Microsoft is the sole usable option, so the normal path stays one
  // step for staff while the owner keeps a way in when Entra is broken.
  const autoRedirect = microsoftReady && !passwordAvailable;

  useEffect(() => {
    if (!autoRedirect || !login.data?.url) return;
    window.location.replace(login.data.url);
  }, [autoRedirect, login.data?.url]);

  const transitioning = autoRedirect || (methodsLoading && login.isLoading);
  const presentation = callbackError
    ? {
        icon: AlertTriangle,
        tone: "text-destructive",
        heading: "لم تكتمل محاولة تسجيل الدخول",
        body: "رفض الخادم إتمام الجلسة القادمة من Microsoft. يحدث ذلك عند انتهاء صلاحية المحاولة، أو عند تغيّر الإعداد أثناء الدخول، أو عند عدم استيفاء نوع الحساب لسياسة المنصة. جميع محاولات الدخول تُسجَّل في سجل التدقيق.",
      }
    : presentFor(login.data?.reason, login.data?.message);
  const blockers = login.data?.blockers ?? [];
  const Icon = presentation.icon;

  if (transitioning) {
    return (
      <main className="min-h-screen bg-background px-6 flex items-center justify-center" dir="rtl">
        <section className="w-full max-w-md rounded-3xl border bg-card p-7 text-center shadow-xl">
          <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10">
            <Loader2 className="h-7 w-7 animate-spin text-primary" />
          </div>
          <h1 className="text-2xl font-bold text-foreground">تسجيل الدخول إلى HRB</h1>
          <p className="mt-3 text-sm leading-7 text-muted-foreground">
            جاري التحقق من خدمة Microsoft وتحويلك إلى صفحة تسجيل الدخول الآمنة...
          </p>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-background px-6 py-10 flex items-center justify-center" dir="rtl">
      <section className="w-full max-w-md rounded-3xl border bg-card p-7 shadow-xl">
        <div className="text-center">
          <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10">
            <LogIn className="h-7 w-7 text-primary" />
          </div>
          <h1 className="text-2xl font-bold text-foreground">تسجيل الدخول إلى HRB</h1>
        </div>

        {microsoftReady && login.data?.url && (
          <a
            href={login.data.url}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"
          >
            <LogIn className="h-4 w-4" />
            الدخول عبر حساب Microsoft
          </a>
        )}

        {!microsoftReady && (
          <div className="mt-6 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5 text-right">
            <p className="flex items-center gap-2 text-sm font-semibold text-amber-700 dark:text-amber-300">
              <Icon className={`h-4 w-4 ${presentation.tone}`} />
              {presentation.heading}
            </p>
            <p className="mt-1.5 text-xs leading-6 text-muted-foreground">
              {login.error
                ? "تعذر التحقق من خدمة Microsoft حالياً. المنصة ما زالت متاحة، ولم يتم فقد أي بيانات."
                : presentation.body}
            </p>
            {blockers.length > 0 && (
              <ul className="mt-2.5 space-y-1.5">
                {blockers.map(code => (
                  <li key={code} className="text-[11px] leading-6 text-amber-700 dark:text-amber-300">
                    <span className="font-mono opacity-70" dir="ltr">
                      {code}
                    </span>
                    <span className="mx-1">—</span>
                    {BLOCKER_EXPLANATIONS[code] ?? "عنصر إعداد مطلوب غير مكتمل."}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {passwordAvailable && (
          <>
            <div className="mt-6 flex items-center gap-3">
              <span className="h-px flex-1 bg-border" />
              <span className="text-xs text-muted-foreground">
                {microsoftReady ? "أو دخول المالك المباشر" : "دخول المالك المباشر"}
              </span>
              <span className="h-px flex-1 bg-border" />
            </div>
            <OwnerPasswordForm />
            <p className="mt-3 text-center text-[11px] leading-6 text-muted-foreground">
              هذا المسار مخصص لمالك المنصة عند تعذّر الدخول عبر Microsoft. تُسجَّل كل محاولة في سجل التدقيق.
            </p>
          </>
        )}

        <div className="mt-6 flex items-center gap-3">
          <span className="h-px flex-1 bg-border" />
          <span className="text-xs text-muted-foreground">دخول المشترك برمز مؤقت</span>
          <span className="h-px flex-1 bg-border" />
        </div>
        <SubscriberOtpForm />

        {!passwordAvailable && !microsoftReady && (
          <button
            type="button"
            onClick={() => login.refetch()}
            disabled={login.isFetching}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${login.isFetching ? "animate-spin" : ""}`} />
            إعادة التحقق
          </button>
        )}

        <Link href="/settings/microsoft-oauth" className="mt-5 block text-center text-sm text-primary hover:underline">
          إعداد تسجيل الدخول عبر Microsoft
        </Link>
        <a href="/" className="mt-3 block text-center text-sm text-muted-foreground hover:underline">
          العودة إلى الصفحة الرئيسية
        </a>
      </section>
    </main>
  );
}
