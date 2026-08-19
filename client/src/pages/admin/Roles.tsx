import { AlertCircle, Boxes, KeyRound, RefreshCw, ShieldCheck } from "lucide-react";
import { trpc } from "@/lib/trpc";

export default function Roles() {
  const modulesQuery = trpc.modules.current.useQuery(undefined, {
    retry: 1,
    staleTime: 30_000,
  });

  const data = modulesQuery.data;
  const permissions = data?.access.permissions ?? [];
  const enabledModules = data?.enabledModules ?? [];

  return (
    <div className="space-y-5 p-4 md:p-6" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
            <ShieldCheck className="h-6 w-6 text-primary" />
            الأدوار والصلاحيات الفعالة
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
            قراءة مباشرة للصلاحيات والوحدات التي يطبقها الخادم على الجلسة الحالية؛ لا توجد شارات صلاحية ثابتة أو افتراضية.
          </p>
        </div>
        <button
          type="button"
          onClick={() => modulesQuery.refetch()}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-medium hover:bg-muted"
        >
          <RefreshCw className={`h-4 w-4 ${modulesQuery.isFetching ? "animate-spin" : ""}`} />
          تحديث
        </button>
      </div>

      {modulesQuery.isError ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <AlertCircle className="mx-auto mb-3 h-9 w-9 text-red-600" />
          <p className="font-semibold text-red-800">تعذر تحميل الصلاحيات</p>
          <p className="mt-1 text-sm text-red-600">{modulesQuery.error.message}</p>
        </div>
      ) : modulesQuery.isLoading ? (
        <div className="grid gap-3 md:grid-cols-3">
          {[1, 2, 3].map(item => <div key={item} className="h-32 animate-pulse rounded-2xl border border-border bg-card" />)}
        </div>
      ) : data ? (
        <>
          <div className="grid gap-3 md:grid-cols-3">
            <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <p className="text-xs text-muted-foreground">الدور الفعال</p>
              <p className="mt-1 text-xl font-bold text-foreground">{data.access.role}</p>
            </section>
            <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-700">
                <KeyRound className="h-5 w-5" />
              </div>
              <p className="text-xs text-muted-foreground">الصلاحيات الممنوحة</p>
              <p className="mt-1 text-xl font-bold text-foreground">{permissions.length}</p>
            </section>
            <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/10 text-blue-700">
                <Boxes className="h-5 w-5" />
              </div>
              <p className="text-xs text-muted-foreground">الوحدات المفعلة</p>
              <p className="mt-1 text-xl font-bold text-foreground">{enabledModules.length}</p>
            </section>
          </div>

          <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <h2 className="font-bold text-foreground">الصلاحيات</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {permissions.length > 0 ? permissions.map(permission => (
                <span key={permission} className="rounded-full border border-border bg-muted/50 px-3 py-1.5 font-mono text-xs text-foreground">
                  {permission}
                </span>
              )) : <span className="text-sm text-muted-foreground">لا توجد صلاحيات مسجلة للحساب.</span>}
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <h2 className="font-bold text-foreground">الوحدات المفعلة للمؤسسة</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              {enabledModules.map(module => (
                <span key={module} className="rounded-full bg-primary/10 px-3 py-1.5 font-mono text-xs font-medium text-primary">
                  {module}
                </span>
              ))}
            </div>
          </section>
        </>
      ) : null}

      <div className="rounded-2xl border border-border bg-muted/30 p-4 text-sm leading-6 text-muted-foreground">
        تعديل الأدوار نفسه غير مفعّل من هذه الشاشة؛ الإجراء حساس ويحتاج مسار كتابة مستقلًا مع سجل تدقيق واختبارات فصل المؤسسات. القراءة الحالية هي مصدر الحقيقة الذي تستخدمه حراسة المسارات نفسها.
      </div>
    </div>
  );
}
