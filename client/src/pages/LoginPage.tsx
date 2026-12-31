import { trpc } from "@/lib/trpc";
import { PhoneLogin } from "@/components/PhoneLogin";
import InterfaceReader from "@/components/InterfaceReader";
import GoogleIdentityButton from "./GoogleIdentityButton";
import { TRIAL_TERMS_VERSION, TRIAL_TERMS_AR } from "@shared/trialTerms";
import { PROFESSIONS, INDIVIDUAL_TERMS_AR } from "@shared/individualAccount";
import { isNativeShell } from "@/lib/nativeRuntime";
import { resolveMarketingReturnTarget } from "@/lib/marketingEntry";
import {
  passwordLoginSchema,
  otpStartSchema,
  otpVerifySchema,
  signupStartSchema,
  signupVerifySchema,
  individualProfile,
  individualSignupStartSchema,
  individualSignupVerifySchema,
  resetStartSchema,
  resetVerifySchema,
  zodFieldErrors,
  publicAuthError,
  type FieldErrors,
} from "@/lib/authEntry";
import { Building2, KeyRound, Loader2, LogIn, Mail, MessageCircle, ShieldCheck, Smartphone, UserPlus } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";

type EntryMode = "login" | "signup" | "forgot";
type AccountType = "business" | "individual";
type MethodState = {
  password: boolean;
  microsoft: boolean;
  emailOtp?: { configured: boolean };
  phoneOtp?: { configured: boolean };
};
type OAuthProviderMap = {
  google?: { configured: boolean; mode: "identity" | "oauth" };
  microsoft?: { configured: boolean };
};

function useAuthReadiness() {
  const [methods, setMethods] = useState<MethodState | null>(null);
  const [providers, setProviders] = useState<OAuthProviderMap | null>(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setMethods(null);
    setProviders(null);

    const timeout = window.setTimeout(() => controller.abort(), 10_000);
    let disposed = false;
    const read = async (url: string) => {
      const response = await fetch(url, {
        credentials: "same-origin",
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("readiness_unavailable");
      return response.json();
    };

    void Promise.allSettled([
      read("/api/auth/methods"),
      read("/api/auth/providers"),
    ]).then(([methodsResult, providersResult]) => {
      window.clearTimeout(timeout);
      if (disposed) return;

      if (methodsResult.status === "fulfilled") {
        const value = methodsResult.value;
        if (
          value &&
          typeof value.password === "boolean" &&
          typeof value.emailOtp?.configured === "boolean"
        ) {
          setMethods({
            password: value.password,
            microsoft: Boolean(value.microsoft),
            emailOtp: { configured: value.emailOtp.configured },
            phoneOtp: { configured: value.phoneOtp?.configured === true },
          });
        }
      }

      if (providersResult.status === "fulfilled") {
        const value = providersResult.value;
        if (value && typeof value === "object") {
          setProviders({
            google:
              typeof value.google?.configured === "boolean"
                ? {
                    configured: value.google.configured,
                    mode: value.google.mode === "identity" ? "identity" : "oauth",
                  }
                : undefined,
            microsoft:
              typeof value.microsoft?.configured === "boolean"
                ? { configured: value.microsoft.configured }
                : undefined,
          });
        }
      }

      setLoading(false);
    });

    return () => {
      disposed = true;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [revision]);

  return {
    methods,
    providers,
    loading,
    retry: () => setRevision(value => value + 1),
  };
}

function FieldError({ id, value }: { id: string; value?: string }) {
  if (!value) return null;
  return (
    <p id={id} role="alert" aria-live="polite" className="mt-1 text-xs text-destructive">
      {value}
    </p>
  );
}

function FormError({ value }: { value: string | null }) {
  if (!value) return null;
  return (
    <p role="alert" aria-live="polite" className="rounded-xl bg-destructive/5 px-3 py-2 text-xs text-destructive">
      {value}
    </p>
  );
}

async function postJson(url: string, payload: unknown) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
  });
  const body = await response.json().catch(() => ({}));
  return { response, body };
}

function finishLogin(redirectTo: unknown) {
  const requested = new URLSearchParams(window.location.search).get("next");
  window.location.assign(
    resolveMarketingReturnTarget(redirectTo, requested, window.location.origin),
  );
}

const inputClass =
  "w-full rounded-xl border bg-background px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60";
const primaryButton =
  "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-60";
const secondaryButton =
  "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border px-5 py-2.5 text-sm font-semibold disabled:opacity-60";

function PasswordLogin({ onForgot }: { onForgot?: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;

    const parsed = passwordLoginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed));
      return;
    }

    setErrors({});
    setFormError(null);
    setPending(true);
    inFlight.current = true;

    try {
      const { response, body } = await postJson("/api/auth/login", parsed.data);
      if (response.ok && body?.ok) {
        finishLogin(body.redirectTo);
        return;
      }
      setFormError(publicAuthError(body?.error, response.status));
    } catch {
      setFormError("تعذّر الاتصال. حاول مجددًا.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate aria-busy={pending}>
      <div>
        <label htmlFor="hrb-email" className="mb-1.5 block text-sm font-medium">البريد الإلكتروني</label>
        <input
          id="hrb-email"
          type="email"
          dir="ltr"
          autoComplete="username"
          value={email}
          onChange={event => {
            setEmail(event.target.value);
            setErrors(current => ({ ...current, email: "" }));
          }}
          disabled={pending}
          aria-invalid={Boolean(errors.email)}
          aria-describedby="hrb-email-error"
          className={inputClass}
        />
        <FieldError id="hrb-email-error" value={errors.email} />
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <label htmlFor="hrb-password" className="text-sm font-medium">كلمة المرور</label>
          {onForgot && (
            <button type="button" onClick={onForgot} disabled={pending} className="text-xs text-primary hover:underline">
              نسيت كلمة المرور؟
            </button>
          )}
        </div>
        <input
          id="hrb-password"
          type="password"
          dir="ltr"
          autoComplete="current-password"
          value={password}
          onChange={event => {
            setPassword(event.target.value);
            setErrors(current => ({ ...current, password: "" }));
          }}
          disabled={pending}
          aria-invalid={Boolean(errors.password)}
          aria-describedby="hrb-password-error"
          className={inputClass}
        />
        <FieldError id="hrb-password-error" value={errors.password} />
      </div>

      <FormError value={formError} />
      <button type="submit" disabled={pending} className={primaryButton}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
        تسجيل الدخول
      </button>
    </form>
  );
}

function normalizeEmailCode(value: string) {
  return value
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, "")
    .slice(0, 6);
}

// The server enforces the limit. A wall-clock deadline keeps the countdown
// accurate when a phone pauses the page while the user checks their inbox.
function useEmailCode(email: string) {
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [cooldown, setCooldown] = useState<{ address: string; until: number } | null>(null);
  const [remaining, setRemaining] = useState(0);
  const inFlight = useRef(false);
  const address = email.trim().toLowerCase();
  const wait = cooldown?.address === address ? remaining : 0;

  useEffect(() => {
    if (!cooldown) return;
    const { until } = cooldown;
    function tick() {
      const seconds = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setRemaining(seconds);
      if (!seconds) setCooldown(null);
    }
    const timer = window.setInterval(tick, 1000);
    window.addEventListener("focus", tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, [cooldown]);

  function edit() {
    if (inFlight.current) return;
    setSent(false);
    setCode("");
    setErrors({});
    setFormError(null);
  }

  async function submitCode(url: string, payload: unknown, step: "request" | "verify" | "reset") {
    if (inFlight.current || (step === "request" && wait > 0)) return;
    inFlight.current = true;
    setPending(true);
    setErrors({});
    setFormError(null);
    try {
      const { response, body } = await postJson(url, payload);
      const ok = response.ok && (step === "reset" ? body?.ok === true : body?.success === true);
      if (step === "request" && (ok || response.status === 429)) {
        setCooldown({ address, until: Date.now() + 60_000 });
        setRemaining(60);
      }
      if (ok) {
        if (step === "request") {
          setCode("");
          setSent(true);
        } else {
          finishLogin(body.redirectTo);
        }
      } else if (body?.error === "TRIAL_TERMS_REQUIRED") {
        setFormError("حدّث الصفحة وراجع شروط التجربة الحالية قبل المتابعة.");
      } else if (body?.error === "EMAIL_OTP_UNAVAILABLE") {
        setFormError("الإرسال بالبريد غير متاح حاليًا. استخدم إحدى طرق الدخول الأخرى.");
      } else if (step === "request" && response.status === 503) {
        setFormError("تعذّر طلب الرمز الآن. تحقق من عنوان البريد وحاول لاحقًا.");
      } else if (step !== "request" && response.status === 401) {
        setFormError("تحقق من آخر رمز وصلك أو اطلب رمزًا جديدًا بعد انتهاء المهلة.");
      } else {
        setFormError(publicAuthError(body?.error, response.status));
      }
    } catch {
      setFormError("تعذّر الاتصال. تحقق من الشبكة ثم أعد المحاولة.");
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return { code, setCode, sent, errors, setErrors, formError, pending, wait, edit, submitCode };
}

function EmailCodeEntry({ id, flow, onResend, onEdit, canResend = true }: {
  id: "otp" | "signup" | "reset";
  flow: ReturnType<typeof useEmailCode>;
  onResend: () => void;
  onEdit?: () => void;
  canResend?: boolean;
}) {
  const { code, setCode, errors, pending, wait } = flow;
  const fieldId = id + "-code";
  return (
    <div className="space-y-2">
      <p role="status" className="text-sm leading-6 text-muted-foreground">
        {id === "signup" ? "تحقّق من بريدك لإكمال التسجيل." : "إذا كان حسابك مؤهلًا، تحقّق من بريدك."}
        {" "}استخدم آخر رمز خلال خمس دقائق. راجع الرسائل غير المرغوب فيها أيضًا.
      </p>
      <label htmlFor={fieldId} className="block text-sm font-medium">
        {id === "reset" ? "رمز الاستعادة" : "رمز التحقق"}
      </label>
      <input
        id={fieldId}
        dir="ltr"
        inputMode="numeric"
        autoComplete="one-time-code"
        value={code}
        onChange={event => setCode(normalizeEmailCode(event.target.value))}
        disabled={pending}
        aria-invalid={Boolean(errors.code)}
        aria-describedby={fieldId + "-error"}
        className={inputClass + " text-center text-lg tracking-widest tabular-nums"}
      />
      <FieldError id={fieldId + "-error"} value={errors.code} />
      <div className="flex flex-wrap items-center justify-between gap-x-3 text-sm">
        <button type="button" className="min-h-11 font-semibold text-primary disabled:opacity-60"
          disabled={pending || !canResend || wait > 0} onClick={onResend}>
          {wait > 0 ? `إعادة الإرسال بعد ${wait} ث` : "إعادة إرسال الرمز"}
        </button>
        <button type="button" className="min-h-11 text-muted-foreground underline disabled:opacity-60"
          disabled={pending} onClick={() => { flow.edit(); onEdit?.(); }}>
          تعديل البريد
        </button>
      </div>
    </div>
  );
}

function EmailOtpLogin() {
  const [email, setEmail] = useState("");
  const flow = useEmailCode(email);
  const { code, sent, errors, setErrors, formError, pending, wait } = flow;

  function submit(verify: boolean) {
    const parsed = verify
      ? otpVerifySchema.safeParse({ email, code })
      : otpStartSchema.safeParse({ email });
    if (!parsed.success) return setErrors(zodFieldErrors(parsed));
    return flow.submitCode(
      verify ? "/api/auth/verify-otp" : "/api/auth/request-otp",
      parsed.data, verify ? "verify" : "request",
    );
  }

  return (
    <form onSubmit={event => { event.preventDefault(); void submit(sent); }} className="space-y-4" noValidate aria-busy={pending}>
      <div>
        <label htmlFor="otp-email" className="mb-1.5 block text-sm font-medium">البريد الإلكتروني</label>
        <input
          id="otp-email"
          type="email"
          dir="ltr"
          autoComplete="username"
          value={email}
          onChange={event => setEmail(event.target.value)}
          disabled={pending || sent}
          aria-invalid={Boolean(errors.email)}
          aria-describedby="otp-email-error"
          className={inputClass}
        />
        <FieldError id="otp-email-error" value={errors.email} />
      </div>

      {sent && <EmailCodeEntry id="otp" flow={flow} onResend={() => void submit(false)} />}

      <FormError value={formError} />
      <button type="submit" disabled={pending || (!sent && wait > 0)} className={secondaryButton}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
        {sent ? "تحقق وادخل" : wait > 0 ? `أعد المحاولة بعد ${wait} ث` : "إرسال رمز الدخول"}
      </button>
    </form>
  );
}

function Signup({
  accountType,
  onAccountTypeChange,
  emailReady,
  googleReady,
  googleIdentity,
  microsoftReady,
  microsoftLoginUrl,
}: {
  accountType: AccountType;
  onAccountTypeChange: (type: AccountType) => void;
  emailReady: boolean;
  googleReady: boolean;
  googleIdentity: boolean;
  microsoftReady: boolean;
  microsoftLoginUrl: string | null;
}) {
  const individual = accountType === "individual";
  const [profession, setProfession] = useState("");
  const profile = individual ? individualProfile(profession) : null;
  const [businessName, setBusinessName] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  const [ownerName, setOwnerName] = useState("");
  const [email, setEmail] = useState("");
  const flow = useEmailCode(email);
  const { code, sent, errors, setErrors, formError, pending, wait } = flow;
  const signupReady = termsAccepted && (!individual || !!profile);
  const locked = pending || sent || googlePending;

  function validateBusinessName() {
    const parsed = signupStartSchema.shape.businessName.safeParse(businessName);
    if (!parsed.success) {
      setErrors(current => ({ ...current, businessName: parsed.error.issues[0].message }));
      return false;
    }
    return true;
  }

  function startFederatedSignup(provider: "google" | "microsoft") {
    if (locked || !signupReady || (!individual && !validateBusinessName())) return;
    const base = provider === "google" ? "/api/auth/signup/oauth/google" : microsoftLoginUrl;
    if (!base) return;
    const url = new URL(base, window.location.origin);
    if (url.origin !== window.location.origin) return;
    url.searchParams.set("intent", "signup");
    if (profile) {
      url.searchParams.set("accountType", profile.accountType);
      url.searchParams.set("profession", profile.profession);
    } else {
      url.searchParams.set("businessName", businessName.trim());
    }
    url.searchParams.set("termsAccepted", "true");
    url.searchParams.set("termsVersion", profile?.termsVersion ?? TRIAL_TERMS_VERSION);
    window.location.assign(`${url.pathname}${url.search}`);
  }

  function submit(verify: boolean) {
    if (!emailReady || googlePending || !signupReady) return;
    const parsed = individual
      ? (verify ? individualSignupVerifySchema : individualSignupStartSchema).safeParse({ ownerName, email, code })
      : (verify ? signupVerifySchema : signupStartSchema).safeParse({ businessName, ownerName, email, code });
    if (!parsed.success) return setErrors(zodFieldErrors(parsed));

    const payload = profile
      ? { ...parsed.data, ...profile, termsAccepted: true }
      : { ...(verify ? parsed.data : { email: parsed.data.email }), termsAccepted: true, termsVersion: TRIAL_TERMS_VERSION };
    return flow.submitCode(
      verify ? "/api/auth/subscription/verify" : "/api/auth/subscription/start",
      payload,
      verify ? "verify" : "request",
    );
  }

  const anyReady = emailReady || googleReady || microsoftReady;
  if (!anyReady) {
    return <p role="status" className="text-sm text-muted-foreground">التسجيل غير متاح مؤقتًا. حاول لاحقًا.</p>;
  }

  return (
    <div className="space-y-5">
      <fieldset disabled={locked}>
        <legend className="mb-1.5 text-sm font-medium">نوع الحساب</legend>
        <div className="grid grid-cols-2 gap-2">
          {(["individual", "business"] as const).map(type => (
            <label key={type} className={`flex min-h-12 items-center gap-2 rounded-xl border px-3 py-2 text-sm font-semibold ${type === accountType ? "border-primary bg-primary/5 text-primary" : ""} ${locked ? "opacity-60" : "cursor-pointer"}`}>
              <input type="radio" name="accountType" value={type} className="h-4 w-4 accent-primary"
                checked={type === accountType} onChange={() => onAccountTypeChange(type)} />
              {type === "individual" ? "حساب فردي" : "حساب منشأة"}
            </label>
          ))}
        </div>
      </fieldset>

      {individual ? (
        <div>
          <label htmlFor="signup-profession" className="mb-1.5 block text-sm font-medium">المهنة</label>
          <select id="signup-profession" required value={profession} disabled={locked}
            onChange={event => setProfession(event.target.value)} className={inputClass}
            aria-describedby="signup-profession-info">
            <option value="" disabled>اختر مهنتك</option>
            {Object.entries(PROFESSIONS).map(([slug, label]) => <option key={slug} value={slug}>{label}</option>)}
          </select>
          <p id="signup-profession-info" className="mt-1.5 text-xs leading-5 text-muted-foreground">
            اختيار المهنة للتعريف بك فقط ولا يمنحك صلاحيات على أي منشأة.
          </p>
        </div>
      ) : (
        <div>
          <label htmlFor="signup-business" className="mb-1.5 block text-sm font-medium">اسم المنشأة</label>
          <input
            id="signup-business"
            autoComplete="organization"
            value={businessName}
            onChange={event => {
              setBusinessName(event.target.value);
              setErrors(current => ({ ...current, businessName: "" }));
            }}
            disabled={locked}
            aria-invalid={Boolean(errors.businessName)}
            aria-describedby="signup-business-error"
            className={inputClass}
          />
          <FieldError id="signup-business-error" value={errors.businessName} />
        </div>
      )}

      <div className="space-y-3 rounded-xl border border-border p-3 text-sm">
        <details>
          <summary className="cursor-pointer font-semibold text-primary">
            {individual ? "شروط الحساب الفردي" : "شروط تجربة مَدار الأعمال"}
          </summary>
          <p className="mt-2 whitespace-pre-line leading-7">{individual ? INDIVIDUAL_TERMS_AR : TRIAL_TERMS_AR}</p>
        </details>
        <label className="flex cursor-pointer items-start gap-2">
          <input
            type="checkbox"
            required
            checked={termsAccepted}
            onChange={event => setTermsAccepted(event.target.checked)}
            disabled={pending || googlePending}
            className="mt-0.5 h-5 w-5 shrink-0 accent-primary"
          />
          <span>{individual ? "أوافق على شروط الحساب الفردي." : "أوافق على شروط التجربة لإنشاء حساب المنشأة."}</span>
        </label>
      </div>

      {(googleReady || microsoftReady) && (
        <div className="grid gap-2 sm:grid-cols-2">
          {googleReady && googleIdentity && !pending && !sent && (
            <div className="sm:col-span-2">
              {signupReady && (individual || signupStartSchema.shape.businessName.safeParse(businessName).success) ? (
                <GoogleIdentityButton
                  intent="signup"
                  {...(profile ? { profession: profile.profession } : { businessName })}
                  termsAccepted={termsAccepted}
                  onPending={setGooglePending}
                  onSuccess={finishLogin}
                />
              ) : (
                <p className="text-sm text-muted-foreground">{individual
                  ? "للتسجيل عبر Google، اختر مهنتك ووافق على شروط الحساب الفردي."
                  : "للتسجيل عبر Google، أدخل اسم المنشأة ووافق على شروط التجربة."}</p>
              )}
            </div>
          )}
          {googleReady && !googleIdentity && (
            <button type="button" onClick={() => startFederatedSignup("google")} disabled={locked || !signupReady} className={secondaryButton}>
              إنشاء حساب عبر Google
            </button>
          )}
          {microsoftReady && microsoftLoginUrl && (
            <button type="button" onClick={() => startFederatedSignup("microsoft")} disabled={locked || !signupReady} className={secondaryButton}>
              <ShieldCheck className="h-4 w-4 text-primary" />
              إنشاء حساب عبر Microsoft
            </button>
          )}
        </div>
      )}

      {emailReady && (
        <>
          {(googleReady || microsoftReady) && (
            <div className="flex items-center gap-3">
              <span className="h-px flex-1 bg-border" />
              <span className="text-xs text-muted-foreground">أو التسجيل بالبريد</span>
              <span className="h-px flex-1 bg-border" />
            </div>
          )}

          <form onSubmit={event => { event.preventDefault(); void submit(sent); }} className="space-y-4" noValidate aria-busy={pending}>
            <div>
              <label htmlFor="signup-owner" className="mb-1.5 block text-sm font-medium">{individual ? "اسمك" : "اسم المسؤول"}</label>
              <input
                id="signup-owner"
                autoComplete="name"
                value={ownerName}
                onChange={event => {
                  setOwnerName(event.target.value);
                  setErrors(current => ({ ...current, ownerName: "" }));
                }}
                disabled={locked}
                aria-invalid={Boolean(errors.ownerName)}
                aria-describedby="signup-owner-error"
                className={inputClass}
              />
              <FieldError id="signup-owner-error" value={errors.ownerName} />
            </div>

            <div>
              <label htmlFor="signup-email" className="mb-1.5 block text-sm font-medium">البريد الإلكتروني</label>
              <input
                id="signup-email"
                type="email"
                dir="ltr"
                autoComplete="email"
                value={email}
                onChange={event => {
                  setEmail(event.target.value);
                  setErrors(current => ({ ...current, email: "" }));
                }}
                disabled={locked}
                aria-invalid={Boolean(errors.email)}
                aria-describedby="signup-email-error"
                className={inputClass}
              />
              <FieldError id="signup-email-error" value={errors.email} />
            </div>

            {sent && (
              <EmailCodeEntry id="signup" flow={flow} canResend={signupReady && !googlePending}
                onResend={() => void submit(false)} />
            )}

            <FormError value={formError} />
            <button type="submit" disabled={pending || googlePending || !signupReady || (!sent && wait > 0)} className={primaryButton}>
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
              {sent ? "تحقق وأنشئ الحساب" : wait > 0 ? `أعد المحاولة بعد ${wait} ث` : "إرسال رمز التحقق"}
            </button>
          </form>
        </>
      )}
      {individual && <WhatsAppLater />}
    </div>
  );
}

function WhatsAppLater() {
  return (
    <button type="button" disabled className={secondaryButton}>
      <MessageCircle className="h-4 w-4" />
      واتساب (يتوفر لاحقًا)
    </button>
  );
}

function ForgotPassword({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const flow = useEmailCode(email);
  const { code, sent, errors, setErrors, formError, pending, wait } = flow;

  function submit(verify: boolean) {
    if (!verify) {
      const started = resetStartSchema.safeParse({ email });
      if (!started.success) return setErrors(zodFieldErrors(started));
      return flow.submitCode("/api/auth/forgot-password", started.data, "request");
    }
    const verified = resetVerifySchema.safeParse({ email, code, newPassword, confirmPassword });
    if (!verified.success) return setErrors(zodFieldErrors(verified));
    return flow.submitCode("/api/auth/reset-password", {
      email: verified.data.email,
      code: verified.data.code,
      newPassword: verified.data.newPassword,
    }, "reset");
  }

  return (
    <form onSubmit={event => { event.preventDefault(); void submit(sent); }} className="space-y-4" noValidate aria-busy={pending}>
      <div>
        <label htmlFor="reset-email" className="mb-1.5 block text-sm font-medium">البريد الإلكتروني</label>
        <input
          id="reset-email"
          type="email"
          dir="ltr"
          autoComplete="username"
          value={email}
          onChange={event => setEmail(event.target.value)}
          disabled={pending || sent}
          aria-invalid={Boolean(errors.email)}
          aria-describedby="reset-email-error"
          className={inputClass}
        />
        <FieldError id="reset-email-error" value={errors.email} />
      </div>

      {sent && (
        <>
          <EmailCodeEntry id="reset" flow={flow} onResend={() => void submit(false)}
            onEdit={() => { setNewPassword(""); setConfirmPassword(""); }} />

          <div>
            <label htmlFor="reset-password" className="mb-1.5 block text-sm font-medium">كلمة المرور الجديدة</label>
            <input
              id="reset-password"
              type="password"
              dir="ltr"
              autoComplete="new-password"
              value={newPassword}
              onChange={event => setNewPassword(event.target.value)}
              disabled={pending}
              aria-invalid={Boolean(errors.newPassword)}
              aria-describedby="reset-password-error"
              className={inputClass}
            />
            <FieldError id="reset-password-error" value={errors.newPassword} />
          </div>

          <div>
            <label htmlFor="reset-confirm" className="mb-1.5 block text-sm font-medium">تأكيد كلمة المرور</label>
            <input
              id="reset-confirm"
              type="password"
              dir="ltr"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={event => setConfirmPassword(event.target.value)}
              disabled={pending}
              aria-invalid={Boolean(errors.confirmPassword)}
              aria-describedby="reset-confirm-error"
              className={inputClass}
            />
            <FieldError id="reset-confirm-error" value={errors.confirmPassword} />
          </div>
        </>
      )}

      <FormError value={formError} />
      <button type="submit" disabled={pending || (!sent && wait > 0)} className={primaryButton}>
        {sent ? "حفظ كلمة المرور" : wait > 0 ? `أعد المحاولة بعد ${wait} ث` : "إرسال رمز الاستعادة"}
      </button>
      <button type="button" onClick={onBack} disabled={pending} className="w-full text-center text-xs text-muted-foreground hover:text-primary">
        العودة إلى تسجيل الدخول
      </button>
    </form>
  );
}

export default function LoginPage() {
  const nativeShell = isNativeShell();
  const readiness = useAuthReadiness();
  const microsoft = trpc.msOAuth.getLoginUrl.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });

  const [mode, setMode] = useState<EntryMode>(() => {
    const requested = new URLSearchParams(window.location.search).get("mode");
    return requested === "signup" ? "signup" : requested === "forgot" ? "forgot" : "login";
  });
  const [accountType, setAccountType] = useState<AccountType>(() =>
    new URLSearchParams(window.location.search).get("accountType") === "individual" ? "individual" : "business",
  );
  const [loginMethod, setLoginMethod] = useState<"password" | "otp" | null>(null);
  const [phoneSelected, setPhoneSelected] = useState(false);

  const callbackError =
    new URLSearchParams(window.location.search).get("auth_error") ??
    new URLSearchParams(window.location.search).get("error");

  const passwordAvailable = readiness.methods?.password === true;
  const emailOtpReady = readiness.methods?.emailOtp?.configured === true;
  const phoneReady = readiness.methods?.phoneOtp?.configured === true;
  const googleReady = !nativeShell && readiness.providers?.google?.configured === true;
  const googleIdentity = readiness.providers?.google?.mode === "identity";
  const microsoftConfigured =
    microsoft.data?.enabled === true &&
    typeof microsoft.data?.url === "string" &&
    microsoft.data?.url === "/api/auth/oauth/microsoft";
  const microsoftReady = !nativeShell && microsoftConfigured;

  const anyLoginReady =
    passwordAvailable || emailOtpReady || phoneReady || googleReady || microsoftReady;
  const busy = readiness.loading || microsoft.isLoading;
  function retryReadiness() {
    readiness.retry();
    void microsoft.refetch();
  }

  useEffect(() => {
    setLoginMethod(null);
    setPhoneSelected(false);
  }, [mode]);

  const selectMode = (next: EntryMode, type = accountType) => {
    setMode(next);
    setAccountType(type);
    setLoginMethod(null);
    setPhoneSelected(false);
    const url = new URL(window.location.href);
    url.searchParams.delete("auth_error");
    url.searchParams.delete("error");
    if (next === "login") url.searchParams.delete("mode");
    else url.searchParams.set("mode", next);
    if (next === "signup" && type === "individual") url.searchParams.set("accountType", "individual");
    else url.searchParams.delete("accountType");
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10" dir="rtl">
      <section className="w-full max-w-lg rounded-3xl border bg-card p-6 shadow-xl sm:p-8">
        <div className="text-center">
          <div className="mb-4 grid grid-cols-[1fr_auto_1fr] items-center">
            <div className="col-start-2 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10">
              {mode === "signup" ? (
                accountType === "individual"
                  ? <UserPlus className="h-7 w-7 text-primary" />
                  : <Building2 className="h-7 w-7 text-primary" />
              ) : (
                <LogIn className="h-7 w-7 text-primary" />
              )}
            </div>
            <InterfaceReader
              key={`${mode}-${accountType}-${loginMethod}-${phoneSelected}`}
              compact
              className="min-h-11 min-w-11 justify-self-end"
            />
          </div>
          <h1 className="text-2xl font-bold">
            {mode === "signup"
              ? "إنشاء حساب مَدار الأعمال"
              : mode === "forgot"
                ? "استعادة كلمة المرور"
                : "تسجيل الدخول إلى مَدار الأعمال"}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {mode === "signup"
              ? accountType === "individual"
                ? "أنشئ مساحتك الشخصية دون الحاجة إلى منشأة أو سجل تجاري."
                : "اختر حسابًا فرديًا أو أنشئ حسابًا لإدارة منشأتك."
              : mode === "forgot"
                ? "تحقق من بريدك ثم عيّن كلمة مرور جديدة."
                : "اختر طريقة الدخول المتاحة لحسابك."}
          </p>
        </div>

        {mode !== "forgot" && (
          <nav aria-label="الدخول والتسجيل" className="mt-6 grid grid-cols-2 gap-1 rounded-2xl border bg-muted/30 p-1">
            <button
              type="button"
              aria-current={mode === "login" ? "page" : undefined}
              onClick={() => selectMode("login")}
              className={`min-h-10 rounded-xl px-3 py-2 text-sm font-semibold ${mode === "login" ? "bg-background text-primary shadow-sm" : "text-muted-foreground"}`}
            >
              تسجيل دخول
            </button>
            <button
              type="button"
              aria-current={mode === "signup" ? "page" : undefined}
              onClick={() => selectMode("signup")}
              className={`min-h-10 rounded-xl px-3 py-2 text-sm font-semibold ${mode === "signup" ? "bg-background text-primary shadow-sm" : "text-muted-foreground"}`}
            >
              حساب جديد
            </button>
          </nav>
        )}

        {mode === "login" && (
          <a href="/login?mode=signup&accountType=individual"
            onClick={event => {
              if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              selectMode("signup", "individual");
            }}
            className="mt-3 flex min-h-11 items-center justify-center gap-2 text-sm font-semibold text-primary hover:underline">
            <UserPlus className="h-4 w-4" />
            إنشاء حساب فردي بدون منشأة
          </a>
        )}

        {callbackError && (
          <div className="mt-5">
            <FormError value={publicAuthError(callbackError)} />
            {["invalid_state", "state_mismatch", "microsoft_callback_failed", "oauth_failed"].includes(callbackError) && (
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                إذا انقطعت جلسة الدخول، افتح hrb.it.com في متصفح الجهاز وابدأ تسجيل الدخول من جديد. أكمل الخطوات في التبويب نفسه.
              </p>
            )}
          </div>
        )}

        {busy ? (
          <div role="status" className="mt-7 flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
            جارٍ تحميل طرق الدخول…
          </div>
        ) : (
          <div className="mt-7">
            {mode !== "forgot" && microsoftReady && microsoft.data?.accountMode === "organization" && (
              <p className="mb-4 rounded-xl bg-muted px-4 py-3 text-sm leading-6 text-muted-foreground">
                دخول Microsoft متاح لحسابات العمل في الدليل المؤسسي المعتمد فقط.
              </p>
            )}
            {mode !== "forgot" && microsoftReady && microsoft.data?.accountMode === "personal" && (
              <p className="mb-4 text-sm text-muted-foreground">دخول Microsoft متاح للحسابات الشخصية فقط.</p>
            )}
            {mode === "signup" && (
              <Signup
                key={accountType}
                accountType={accountType}
                onAccountTypeChange={type => selectMode("signup", type)}
                emailReady={emailOtpReady}
                googleReady={googleReady}
                googleIdentity={googleIdentity}
                microsoftReady={microsoftReady}
                microsoftLoginUrl={microsoft.data?.url ?? null}
              />
            )}

            {mode === "forgot" && (
              emailOtpReady ? (
                <ForgotPassword onBack={() => selectMode("login")} />
              ) : (
                <div className="space-y-4">
                  <p role="status" className="text-sm text-muted-foreground">رمز الاستعادة غير متاح حاليًا. عد إلى تسجيل الدخول لاختيار طريقة أخرى.</p>
                  <button type="button" onClick={retryReadiness} className={secondaryButton}>إعادة التحقق من توفر البريد</button>
                  <button type="button" onClick={() => selectMode("login")} className={secondaryButton}>
                    العودة إلى تسجيل الدخول
                  </button>
                </div>
              )
            )}

            {mode === "login" && (
              <div className="space-y-4">
                {!loginMethod && !phoneSelected ? (
                  <div className="grid gap-3">
                    {googleReady && googleIdentity && (
                      <GoogleIdentityButton intent="login" onSuccess={finishLogin} />
                    )}
                    {googleReady && !googleIdentity && (
                      <a href="/api/auth/oauth/google" className={secondaryButton}>
                        الدخول عبر حساب Google
                      </a>
                    )}
                    {microsoftReady && microsoft.data?.url && (
                      <a href={microsoft.data.url} className={secondaryButton}>
                        <ShieldCheck className="h-4 w-4 text-primary" />
                        الدخول عبر حساب Microsoft
                      </a>
                    )}
                    {passwordAvailable && (
                      <button type="button" onClick={() => setLoginMethod("password")} className={secondaryButton}>
                        <KeyRound className="h-4 w-4 text-primary" />
                        البريد وكلمة المرور
                      </button>
                    )}
                    {emailOtpReady && (
                      <button type="button" onClick={() => setLoginMethod("otp")} className={secondaryButton}>
                        <Mail className="h-4 w-4 text-primary" />
                        الدخول برمز البريد
                      </button>
                    )}
                    {phoneReady && (
                      <button type="button" onClick={() => setPhoneSelected(true)} className={secondaryButton}>
                        <Smartphone className="h-4 w-4 text-primary" />
                        الدخول برقم الجوال
                      </button>
                    )}
                    <WhatsAppLater />

                    {!anyLoginReady && (
                      <div className="space-y-3">
                        <p role="status" className="text-sm text-muted-foreground">
                          تعذّر تحميل طريقة دخول متاحة الآن.
                        </p>
                        <button
                          type="button"
                          onClick={retryReadiness}
                          className={secondaryButton}
                        >
                          إعادة المحاولة
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-2xl border bg-muted/20 p-4">
                    {loginMethod === "password" && passwordAvailable && (
                      <PasswordLogin
                        onForgot={emailOtpReady ? () => selectMode("forgot") : undefined}
                      />
                    )}
                    {loginMethod === "otp" && emailOtpReady && <EmailOtpLogin />}
                    {phoneSelected && phoneReady && <PhoneLogin mode="login" onLogin={finishLogin} />}
                    <button
                      type="button"
                      onClick={() => { setLoginMethod(null); setPhoneSelected(false); }}
                      className="mt-4 w-full text-center text-xs font-semibold text-primary hover:underline"
                    >
                      اختيار طريقة أخرى
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {!busy && !emailOtpReady && mode !== "forgot" && !loginMethod && !phoneSelected && (
          <div className="mt-4 space-y-2 text-center text-sm leading-6 text-muted-foreground">
            {(mode === "signup" ? googleReady || microsoftReady : anyLoginReady) && (
              <p>رمز البريد غير متاح حاليًا. اختر إحدى الطرق المتاحة أعلاه.</p>
            )}
            {mode === "signup" && !googleReady && !microsoftReady && (
              <button type="button" onClick={retryReadiness} className={secondaryButton}>
                إعادة التحقق من طرق التسجيل
              </button>
            )}
            {nativeShell && (readiness.providers?.google?.configured || microsoftConfigured) && (
              <a className="block font-semibold text-primary underline" href={mode === "signup"
                ? accountType === "individual"
                  ? "https://hrb.it.com/login?mode=signup&accountType=individual"
                  : "https://hrb.it.com/login?mode=signup"
                : "https://hrb.it.com/login"}
                target="_blank" rel="noopener noreferrer">
                فتح مَدار في متصفح الجهاز لعرض طرق إضافية
              </a>
            )}
          </div>
        )}

        <a href="/" className="mt-6 block text-center text-sm text-muted-foreground hover:text-primary">
          العودة إلى الصفحة الرئيسية
        </a>
      </section>
    </main>
  );
}
