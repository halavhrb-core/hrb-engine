import { AlertCircle, Building2, RefreshCw, ShieldCheck, UserRound } from "lucide-react";
import { trpc } from "@/lib/trpc";

export default function Users() {
  const sessionQuery = trpc.auth.me.useQuery(undefined, { retry: false });
  const modulesQuery = trpc.modules.current.useQuery(undefined, { retry: 1, staleTime: 30_000 });

  const user = sessionQuery.data;
  const tenant = modulesQuery.data?.tenant;
  const isLoading = sessionQuery.isLoading || modulesQuery.isLoading;
  const error = sessionQuery.error ?? modulesQuery.error;

  return (
    <div className="space-y-5 p-4 md:p-6" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
            <UserRound className="h-6 w-6 text-primary" />
            المستخدمون والهوية الحالية
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
            تعرض هذه الشاشة الحساب الموثق في الجلسة والمؤسسة المرتبطة به فقط، ولا تكشف حسابات من مؤسسات أخرى.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            void sessionQuery.refetch();
            void modulesQuery.refetch();
          }}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-medium hover:bg-muted"
        >
          <RefreshCw className={`h-4 w-4 ${sessionQuery.isFetching || modulesQuery.isFetching ? "animate-spin" : ""}`} />
          تحديث
        </button>
      </div>

      {error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <AlertCircle className="mx-auto mb-3 h-9 w-9 text-red-600" />
          <p className="font-semibold text-red-800">تعذر التحقق من الهوية الحالية</p>
          <p className="mt-1 text-sm text-red-600">{error.message}</p>
        </div>
      ) : isLoading ? (
        <div className="grid gap-3 md:grid-cols-2">
          {[1, 2].map(item => <div key={item} className="h-40 animate-pulse rounded-2xl border border-border bg-card" />)}
        </div>
      ) : !user ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
          <AlertCircle className="mx-auto mb-3 h-9 w-9 text-amber-600" />
          <p className="font-semibold text-amber-800">لا توجد جلسة مستخدم صالحة</p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <p className="text-xs font-medium text-muted-foreground">الحساب الحالي</p>
            <h2 className="mt-1 text-lg font-bold text-foreground">{user.name || user.email || "مستخدم HRB"}</h2>
            {user.email && <p className="mt-1 text-sm text-muted-foreground" dir="ltr">{user.email}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">{user.role}</span>
              {user.status && (
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${user.status === "active" ? "bg-emerald-500/10 text-emerald-700" : "bg-amber-500/10 text-amber-700"}`}>
                  {user.status === "active" ? "نشط" : user.status}
                </span>
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-blue-500/10 text-blue-700">
              <Building2 className="h-5 w-5" />
            </div>
            <p className="text-xs font-medium text-muted-foreground">المؤسسة المرتبطة</p>
            <h2 className="mt-1 text-lg font-bold text-foreground">{tenant?.name || "غير متاحة"}</h2>
            {tenant?.code && <p className="mt-1 font-mono text-xs text-muted-foreground">{tenant.code}</p>}
            <p className="mt-4 text-sm text-muted-foreground">
              الحزمة: <span className="font-semibold text-foreground">{tenant?.plan || "—"}</span>
            </p>
          </section>
        </div>
      )}

      <div className="rounded-2xl border border-border bg-muted/30 p-4 text-sm leading-6 text-muted-foreground">
        دليل المستخدمين الكامل وإجراءات إنشاء أو تعطيل الحسابات غير معروضة هنا حتى يتوفر مسار إداري معزول بالمؤسسة ومختبر لمنع العبور بين المؤسسات. هذا يمنع إظهار واجهة إدارة وهمية أو تنفيذ تغيير حساس دون بوابة موثقة.
      </div>
    </div>
  );
}
