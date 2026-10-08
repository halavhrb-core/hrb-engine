import { Link, Navigate, useLocation } from "react-router-dom";
import { CheckCircle2, CircleAlert, Loader2, ScanLine } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { marketingServiceTarget } from "@shared/marketingReturn";

/**
 * A newly created subscriber is not operationally ready merely because OTP/OIDC
 * succeeded. Read the active tenant's server-side identity and legal admission
 * state before resuming the selected service. Module and RBAC guards check it
 * again at the destination; no client flag grants access to data.
 */
export default function SubscriberJourneyGate() {
  const { search } = useLocation();
  const requestedNext = marketingServiceTarget(new URLSearchParams(search).get("next"));
  const journey = trpc.businessOnboarding.journey.useQuery(undefined, {
    retry: 1,
    refetchOnWindowFocus: true,
    refetchInterval: 30_000,
  });
  const status = typeof journey.data?.identity?.verification_status === "string"
    ? journey.data.identity.verification_status : "NOT_SUBMITTED";
  const verified = status === "VERIFIED";
  const admissionGranted = journey.data?.realDataAllowed === true;

  if (journey.isLoading) {
    return <main className="flex min-h-[50vh] items-center justify-center gap-3" dir="rtl">
      <Loader2 className="h-6 w-6 animate-spin" /> جارٍ التحقق من تهيئة المؤسسة…
    </main>;
  }

  if (journey.isError || !journey.data) {
    return <main className="mx-auto max-w-xl space-y-4 p-6 text-center" dir="rtl">
      <CircleAlert className="mx-auto h-8 w-8 text-amber-600" />
      <h1 className="text-xl font-bold">تعذر التحقق من تهيئة المؤسسة</h1>
      <p>لم يُسمح بالدخول إلى الخدمة. أعد التحقق دون إنشاء حساب أو مؤسسة مكررة.</p>
      <button type="button" onClick={() => void journey.refetch()} className="rounded-lg bg-primary px-4 py-3 font-semibold text-primary-foreground">إعادة التحقق</button>
    </main>;
  }

  if (verified && admissionGranted) {
    return <Navigate to={requestedNext ?? "/"} replace />;
  }

  const activationUrl = "/activation" +
    (requestedNext ? "?next=" + encodeURIComponent(requestedNext) : "");

  return <main className="mx-auto max-w-2xl space-y-5 px-4 py-10" dir="rtl">
    <div className="rounded-2xl border bg-card p-6 shadow-sm">
      <h1 className="text-2xl font-bold">أكمل تأسيس مؤسستك قبل تشغيل الخدمات</h1>
      <p className="mt-3 text-sm leading-7 text-muted-foreground">
        تم تسجيل الدخول، لكن تفعيل المؤسسة وقبول بياناتها لم يكتمل بعد.
        وجهة الخدمة محفوظة، ولا تعني حالة التسجيل وجود صلاحية لاستخدام بيانات التشغيل.
      </p>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border p-4">
          <p className="font-semibold">هوية المؤسسة</p>
          <p className="mt-2 text-sm">{verified ? "معتمدة" : status === "PENDING" ? "بانتظار مراجعة الهوية" : "تحتاج استكمالًا أو اعتمادًا"}</p>
        </div>
        <div className="rounded-xl border p-4">
          <p className="font-semibold">قبول البيانات الفعلية</p>
          <p className="mt-2 text-sm">{admissionGranted ? "مفعل" : "غير مفعل — لا وصول إلى بيانات المؤسسة"}</p>
        </div>
      </div>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link to={activationUrl} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 py-3 font-semibold text-primary-foreground">
          <ScanLine className="h-5 w-5" /> استكمال إعداد المؤسسة
        </Link>
        <button type="button" onClick={() => void journey.refetch()} className="inline-flex min-h-11 items-center gap-2 rounded-xl border px-5 py-3 font-semibold">
          <CheckCircle2 className="h-5 w-5" /> التحقق من الاعتماد
        </button>
      </div>
      <p className="mt-5 text-xs text-muted-foreground">بعد الاعتماد النظامي تُستأنف وجهة الخدمة عند توفر صلاحية استخدامها، دون تجاوز عزل المؤسسات.</p>
    </div>
  </main>;
}
