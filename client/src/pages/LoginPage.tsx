import { trpc } from "@/lib/trpc";
import { Loader2, LogIn, RefreshCw } from "lucide-react";
import { useEffect } from "react";

export default function LoginPage() {
  const login = trpc.msOAuth.getLoginUrl.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });

  const ready = Boolean(login.data?.enabled && login.data?.url);

  useEffect(() => {
    if (!ready || !login.data?.url) return;
    window.location.replace(login.data.url);
  }, [ready, login.data?.url]);

  return (
    <main className="min-h-screen bg-background px-6 flex items-center justify-center" dir="rtl">
      <section className="w-full max-w-md rounded-3xl border bg-card p-7 shadow-xl text-center">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          {login.isLoading || ready ? <Loader2 className="h-7 w-7 animate-spin" /> : <LogIn className="h-7 w-7" />}
        </div>

        <h1 className="text-2xl font-bold text-foreground">تسجيل الدخول إلى HRB</h1>

        {login.isLoading || ready ? (
          <p className="mt-3 text-sm leading-7 text-muted-foreground">
            جاري التحقق من خدمة Microsoft وتحويلك إلى صفحة تسجيل الدخول الآمنة...
          </p>
        ) : (
          <>
            <p className="mt-3 text-sm leading-7 text-muted-foreground">
              {login.error
                ? "تعذر التحقق من خدمة تسجيل الدخول حالياً. المنصة ما زالت متاحة، ولم يتم فقد أي صفحة أو بيانات."
                : login.data?.message || "تسجيل الدخول عبر Microsoft غير جاهز حالياً."}
            </p>

            <button
              type="button"
              onClick={() => login.refetch()}
              className="mt-6 inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"
            >
              <RefreshCw className="h-4 w-4" />
              إعادة التحقق
            </button>
          </>
        )}

        <a href="/" className="mt-5 block text-sm text-primary hover:underline">
          العودة إلى الصفحة الرئيسية
        </a>
      </section>
    </main>
  );
}
