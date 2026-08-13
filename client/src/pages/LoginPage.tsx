import { trpc } from "@/lib/trpc";
import { AlertTriangle, Loader2, LogIn, RefreshCw, ShieldOff, Settings } from "lucide-react";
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
        body: "مخزن الإعدادات غير متاح حالياً، ولذلك لا يمكن تأكيد جاهزية تسجيل الدخول. المنصة نفسها لم تفقد أي بيانات.",
      };
    case "configuration_incomplete":
      return {
        icon: Settings,
        tone: "text-amber-500",
        heading: "إعداد الدخول غير مكتمل",
        body: fallbackMessage ?? "إعداد تسجيل الدخول عبر Microsoft غير مكتمل، ولذلك أُوقف الدخول حتى استكماله.",
      };
    case "provider_disabled":
      return {
        icon: ShieldOff,
        tone: "text-muted-foreground",
        heading: "الدخول معطّل إدارياً",
        body: fallbackMessage ?? "إعداد تسجيل الدخول مكتمل لكنه معطّل حالياً بقرار إداري.",
      };
    default:
      return {
        icon: LogIn,
        tone: "text-primary",
        heading: "تسجيل الدخول غير متاح حالياً",
        body: fallbackMessage ?? "تعذّر تحديد حالة خدمة تسجيل الدخول.",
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

export default function LoginPage() {
  const callbackError = useCallbackError();
  const login = trpc.msOAuth.getLoginUrl.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });

  // A failed attempt must not be silently retried, or the user would be pushed
  // straight back into the same failing redirect.
  const ready = Boolean(login.data?.enabled && login.data?.url) && !callbackError;

  useEffect(() => {
    if (!ready || !login.data?.url) return;
    window.location.replace(login.data.url);
  }, [ready, login.data?.url]);

  const transitioning = (login.isLoading || ready) && !callbackError;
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

  return (
    <main className="min-h-screen bg-background px-6 flex items-center justify-center" dir="rtl">
      <section className="w-full max-w-md rounded-3xl border bg-card p-7 shadow-xl text-center">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10">
          {transitioning ? (
            <Loader2 className="h-7 w-7 animate-spin text-primary" />
          ) : (
            <Icon className={`h-7 w-7 ${presentation.tone}`} />
          )}
        </div>

        <h1 className="text-2xl font-bold text-foreground">
          {transitioning ? "تسجيل الدخول إلى HRB" : presentation.heading}
        </h1>

        {transitioning ? (
          <p className="mt-3 text-sm leading-7 text-muted-foreground">
            جاري التحقق من خدمة Microsoft وتحويلك إلى صفحة تسجيل الدخول الآمنة...
          </p>
        ) : (
          <>
            <p className="mt-3 text-sm leading-7 text-muted-foreground">
              {login.error
                ? "تعذر التحقق من خدمة تسجيل الدخول حالياً. المنصة ما زالت متاحة، ولم يتم فقد أي صفحة أو بيانات."
                : presentation.body}
            </p>

            {blockers.length > 0 && (
              <ul className="mt-4 space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-right">
                {blockers.map(code => (
                  <li key={code} className="text-xs leading-6 text-amber-700 dark:text-amber-300">
                    <span className="font-mono text-[11px] opacity-70" dir="ltr">
                      {code}
                    </span>
                    <span className="mx-1">—</span>
                    {BLOCKER_EXPLANATIONS[code] ?? "عنصر إعداد مطلوب غير مكتمل."}
                  </li>
                ))}
              </ul>
            )}

            {callbackError ? (
              <a
                href="/api/auth/oauth/microsoft"
                className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"
              >
                <LogIn className="h-4 w-4" />
                إعادة محاولة الدخول
              </a>
            ) : (
              <button
                type="button"
                onClick={() => login.refetch()}
                disabled={login.isFetching}
                className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-60"
              >
                <RefreshCw className={`h-4 w-4 ${login.isFetching ? "animate-spin" : ""}`} />
                إعادة التحقق
              </button>
            )}

            <Link
              href="/settings/microsoft-oauth"
              className="mt-4 block text-sm text-primary hover:underline"
            >
              إعداد تسجيل الدخول عبر Microsoft
            </Link>
          </>
        )}

        <a href="/" className="mt-5 block text-sm text-muted-foreground hover:underline">
          العودة إلى الصفحة الرئيسية
        </a>
      </section>
    </main>
  );
}
