import { trpc } from "@/lib/trpc";
import { PhoneLogin } from "@/components/PhoneLogin";
import InterfaceReader from "@/components/InterfaceReader";
import GoogleIdentityButton from "./GoogleIdentityButton";
import { TRIAL_TERMS_VERSION, TRIAL_TERMS_AR } from "@shared/trialTerms";
import { isNativeShell } from "@/lib/nativeRuntime";
import { resolveMarketingReturnTarget } from "@/lib/marketingEntry";
import {
  passwordLoginSchema,
  otpStartSchema,
  otpVerifySchema,
  signupStartSchema,
  signupVerifySchema,
  resetStartSchema,
  resetVerifySchema,
  zodFieldErrors,
  publicAuthError,
  type FieldErrors,
} from "@/lib/authEntry";
import { Building2, KeyRound, Loader2, LogIn, Mail, ShieldCheck, Smartphone, UserPlus } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";

type EntryMode = "login" | "signup" | "forgot";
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
      if (controller.signal.aborted) return;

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

    return () => controller.abort();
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

function EmailOtpLogin() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;

    const parsed = sent
      ? otpVerifySchema.safeParse({ email, code })
      : otpStartSchema.safeParse({ email });

    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed));
      return;
    }

    setErrors({});
    setFormError(null);
    setPending(true);
    inFlight.current = true;

    try {
      const url = sent ? "/api/auth/verify-otp" : "/api/auth/request-otp";
      const { response, body } = await postJson(url, parsed.data);
      if (response.ok && body?.success) {
        if (sent) finishLogin(body.redirectTo);
        else setSent(true);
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

      {sent && (
        <div>
          <label htmlFor="otp-code" className="mb-1.5 block text-sm font-medium">رمز التحقق</label>
          <input
            id="otp-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            onChange={event => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            disabled={pending}
            aria-invalid={Boolean(errors.code)}
            aria-describedby="otp-code-error"
            className={inputClass}
          />
          <FieldError id="otp-code-error" value={errors.code} />
        </div>
      )}

      <FormError value={formError} />
      <button type="submit" disabled={pending} className={secondaryButton}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
        {sent ? "تحقق وادخل" : "إرسال رمز الدخول"}
      </button>
    </form>
  );
}

function Signup({
  emailReady,
  googleReady,
  googleIdentity,
  microsoftReady,
  microsoftLoginUrl,
}: {
  emailReady: boolean;
  googleReady: boolean;
  googleIdentity: boolean;
  microsoftReady: boolean;
  microsoftLoginUrl: string | null;
}) {
  const [businessName, setBusinessName] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  const [ownerName, setOwnerName] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);

  function validateBusinessName() {
    const parsed = signupStartSchema.shape.businessName.safeParse(businessName);
    if (!parsed.success) {
      setErrors(current => ({ ...current, businessName: parsed.error.issues[0].message }));
      return false;
    }
    return true;
  }

  function startFederatedSignup(provider: "google" | "microsoft") {
    if (!termsAccepted || !validateBusinessName()) return;
    const base = provider === "google" ? "/api/auth/signup/oauth/google" : microsoftLoginUrl;
    if (!base) return;
    const url = new URL(base, window.location.origin);
    if (url.origin !== window.location.origin) return;
    url.searchParams.set("intent", "signup");
    url.searchParams.set("businessName", businessName.trim());
    url.searchParams.set("termsAccepted", "true");
    url.searchParams.set("termsVersion", TRIAL_TERMS_VERSION);
    window.location.assign(`${url.pathname}${url.search}`);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current || !emailReady || googlePending || !termsAccepted) return;

    const parsed = sent
      ? signupVerifySchema.safeParse({ businessName, ownerName, email, code })
      : signupStartSchema.safeParse({ businessName, ownerName, email });

    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed));
      return;
    }

    setErrors({});
    setFormError(null);
    setPending(true);
    inFlight.current = true;

    try {
      const url = sent
        ? "/api/auth/subscription/verify"
        : "/api/auth/subscription/start";
      const payload = sent
        ? parsed.data
        : { email: parsed.data.email };
      const { response, body } = await postJson(url, {
        ...payload,
        termsAccepted: true,
        termsVersion: TRIAL_TERMS_VERSION,
      });
      if (response.ok && body?.success) {
        if (sent) finishLogin(body.redirectTo);
        else setSent(true);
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

  const anyReady = emailReady || googleReady || microsoftReady;
  if (!anyReady) {
    return <p role="status" className="text-sm text-muted-foreground">التسجيل غير متاح مؤقتًا. حاول لاحقًا.</p>;
  }

  return (
    <div className="space-y-5">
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
          disabled={pending || sent || googlePending}
          aria-invalid={Boolean(errors.businessName)}
          aria-describedby="signup-business-error"
          className={inputClass}
        />
        <FieldError id="signup-business-error" value={errors.businessName} />
      </div>

      <div className="space-y-3 rounded-xl border border-border p-3 text-sm">
        <details>
          <summary className="cursor-pointer font-semibold text-primary">شروط تجربة مَدار الأعمال</summary>
          <p className="mt-2 whitespace-pre-line leading-7">{TRIAL_TERMS_AR}</p>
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
          <span>أوافق على شروط التجربة لإنشاء حساب المنشأة.</span>
        </label>
      </div>

      {(googleReady || microsoftReady) && (
        <div className="grid gap-2 sm:grid-cols-2">
          {googleReady && googleIdentity && !pending && !sent && (
            <div className="sm:col-span-2">
              {termsAccepted && signupStartSchema.shape.businessName.safeParse(businessName).success ? (
                <GoogleIdentityButton
                  intent="signup"
                  businessName={businessName}
                  termsAccepted={termsAccepted}
                  onPending={setGooglePending}
                  onSuccess={finishLogin}
                />
              ) : (
                <p className="text-sm text-muted-foreground">للتسجيل عبر Google، أدخل اسم المنشأة ووافق على شروط التجربة.</p>
              )}
            </div>
          )}
          {googleReady && !googleIdentity && (
            <button type="button" onClick={() => startFederatedSignup("google")} disabled={pending || sent || !termsAccepted} className={secondaryButton}>
              إنشاء حساب عبر Google
            </button>
          )}
          {microsoftReady && microsoftLoginUrl && (
            <button type="button" onClick={() => startFederatedSignup("microsoft")} disabled={pending || sent || googlePending || !termsAccepted} className={secondaryButton}>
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

          <form onSubmit={submit} className="space-y-4" noValidate aria-busy={pending}>
            <div>
              <label htmlFor="signup-owner" className="mb-1.5 block text-sm font-medium">اسم المسؤول</label>
              <input
                id="signup-owner"
                autoComplete="name"
                value={ownerName}
                onChange={event => {
                  setOwnerName(event.target.value);
                  setErrors(current => ({ ...current, ownerName: "" }));
                }}
                disabled={pending || sent}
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
                disabled={pending || sent}
                aria-invalid={Boolean(errors.email)}
                aria-describedby="signup-email-error"
                className={inputClass}
              />
              <FieldError id="signup-email-error" value={errors.email} />
            </div>

            {sent && (
              <div>
                <label htmlFor="signup-code" className="mb-1.5 block text-sm font-medium">رمز التحقق</label>
                <input
                  id="signup-code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={code}
                  onChange={event => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                  disabled={pending}
                  aria-invalid={Boolean(errors.code)}
                  aria-describedby="signup-code-error"
                  className={inputClass}
                />
                <FieldError id="signup-code-error" value={errors.code} />
              </div>
            )}

            <FormError value={formError} />
            <button type="submit" disabled={pending || googlePending || !termsAccepted} className={primaryButton}>
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
              {sent ? "تحقق وأنشئ الحساب" : "إرسال رمز التحقق"}
            </button>
          </form>
        </>
      )}
    </div>
  );
}

function ForgotPassword({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [sent, setSent] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;

    const parsed = sent
      ? resetVerifySchema.safeParse({ email, code, newPassword, confirmPassword })
      : resetStartSchema.safeParse({ email });

    if (!parsed.success) {
      setErrors(zodFieldErrors(parsed));
      return;
    }

    setErrors({});
    setFormError(null);
    setPending(true);
    inFlight.current = true;

    try {
      if (sent) {
        const verified = resetVerifySchema.safeParse({ email, code, newPassword, confirmPassword });
        if (!verified.success) {
          setErrors(zodFieldErrors(verified));
          return;
        }
        const { response, body } = await postJson("/api/auth/reset-password", {
          email: verified.data.email,
          code: verified.data.code,
          newPassword: verified.data.newPassword,
        });
        if (response.ok && body?.ok) {
          finishLogin(body.redirectTo);
          return;
        }
        setFormError(publicAuthError(body?.error, response.status));
      } else {
        const started = resetStartSchema.safeParse({ email });
        if (!started.success) {
          setErrors(zodFieldErrors(started));
          return;
        }
        const { response, body } = await postJson("/api/auth/forgot-password", started.data);
        if (response.ok && body?.success) {
          setSent(true);
          return;
        }
        setFormError(publicAuthError(body?.error, response.status));
      }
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
          <div>
            <label htmlFor="reset-code" className="mb-1.5 block text-sm font-medium">رمز الاستعادة</label>
            <input
              id="reset-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={event => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
              disabled={pending}
              aria-invalid={Boolean(errors.code)}
              aria-describedby="reset-code-error"
              className={inputClass}
            />
            <FieldError id="reset-code-error" value={errors.code} />
          </div>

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
      <button type="submit" disabled={pending} className={primaryButton}>
        {sent ? "حفظ كلمة المرور" : "إرسال رمز الاستعادة"}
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
  const microsoftReady =
    !nativeShell &&
    microsoft.data?.enabled === true &&
    typeof microsoft.data?.url === "string";

  const anyLoginReady =
    passwordAvailable || emailOtpReady || phoneReady || googleReady || microsoftReady;
  const busy = readiness.loading || microsoft.isLoading;

  useEffect(() => {
    setLoginMethod(null);
    setPhoneSelected(false);
  }, [mode]);

  const selectMode = (next: EntryMode) => {
    setMode(next);
    setLoginMethod(null);
    setPhoneSelected(false);
    const url = new URL(window.location.href);
    url.searchParams.delete("auth_error");
    url.searchParams.delete("error");
    if (next === "login") url.searchParams.delete("mode");
    else url.searchParams.set("mode", next);
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10" dir="rtl">
      <section className="w-full max-w-lg rounded-3xl border bg-card p-6 shadow-xl sm:p-8">
        <div className="text-center">
          <div className="mb-4 grid grid-cols-[1fr_auto_1fr] items-center">
            <div className="col-start-2 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10">
              {mode === "signup" ? (
                <Building2 className="h-7 w-7 text-primary" />
              ) : (
                <LogIn className="h-7 w-7 text-primary" />
              )}
            </div>
            <InterfaceReader
              key={`${mode}-${loginMethod}-${phoneSelected}`}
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
              ? "أنشئ حسابًا لإدارة منشأتك."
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
            {mode === "signup" && (
              <Signup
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
                  <p role="status" className="text-sm text-muted-foreground">الاستعادة غير متاحة مؤقتًا. حاول لاحقًا.</p>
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

                    {!anyLoginReady && (
                      <div className="space-y-3">
                        <p role="status" className="text-sm text-muted-foreground">
                          تعذّر تحميل طريقة دخول متاحة الآن.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            readiness.retry();
                            void microsoft.refetch();
                          }}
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

        <a href="/" className="mt-6 block text-center text-sm text-muted-foreground hover:text-primary">
          العودة إلى الصفحة الرئيسية
        </a>
      </section>
    </main>
  );
}
