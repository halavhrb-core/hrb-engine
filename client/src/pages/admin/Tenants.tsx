import { AlertCircle, Building2, RefreshCw, Settings2 } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { trpc } from "@/lib/trpc";

type TenantSummary = {
  id: string;
  code: string;
  name: string;
  plan: string;
  status: string;
  enabledModules: string[];
  activityLabel?: string | null;
  dataAdmission?: { allowed: boolean; reasonCodes: string[] };
};

export default function Tenants() {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const tenantsQuery = trpc.modules.listTenants.useQuery(undefined, {
    retry: 1,
    staleTime: 30_000,
  });
  const tenants = (tenantsQuery.data ?? []) as TenantSummary[];

  const filteredTenants = tenants.filter(tenant => `${tenant.name} ${tenant.code}`.toLocaleLowerCase("ar").includes(search.trim().toLocaleLowerCase("ar")));

  return (
    <div className="space-y-5 p-4 md:p-6" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
            <Building2 className="h-6 w-6 text-primary" />
            المؤسسات
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            حالة حساب كل مؤسسة وأدوات نشاطها. جاهزية إدخال البيانات تظهر بصورة مستقلة.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => tenantsQuery.refetch()}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-medium hover:bg-muted"
          >
            <RefreshCw className={`h-4 w-4 ${tenantsQuery.isFetching ? "animate-spin" : ""}`} />
            تحديث
          </button>
          <button
            type="button"
            onClick={() => navigate("/admin/modules")}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground"
          >
            <Settings2 className="h-4 w-4" />
            إدارة الحزم
          </button>
        </div>
      </div>

      <div className="space-y-2">
        <label htmlFor="tenant-search" className="text-sm font-semibold">ابحث عن مؤسستك أو مصنعك</label>
        <input id="tenant-search" type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="اسم المؤسسة أو رمزها" className="min-h-11 w-full rounded-xl border bg-card px-4" />
        <p className="text-xs text-muted-foreground">هذه قائمة إدارة المؤسسات. تشغيل المخزون والإنتاج يتطلب الدخول بحساب مرتبط بالمؤسسة المحددة.</p>
      </div>
      {!tenantsQuery.isLoading && !tenantsQuery.isError && tenants.length > 0 && filteredTenants.length === 0 && <p role="status">لا توجد مؤسسة مطابقة للبحث.</p>}

      {tenantsQuery.isError ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <AlertCircle className="mx-auto mb-3 h-9 w-9 text-red-600" />
          <p className="font-semibold text-red-800">تعذر تحميل المؤسسات</p>
          <p className="mt-1 text-sm text-red-600">{tenantsQuery.error.message}</p>
        </div>
      ) : tenantsQuery.isLoading ? (
        <div className="grid gap-3 md:grid-cols-2">
          {[1, 2, 3, 4].map(item => (
            <div key={item} className="h-36 animate-pulse rounded-2xl border border-border bg-card" />
          ))}
        </div>
      ) : tenants.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center">
          <Building2 className="mx-auto mb-3 h-10 w-10 text-muted-foreground/40" />
          <p className="font-semibold text-foreground">لا توجد مؤسسات مسجلة</p>
          <p className="mt-1 text-sm text-muted-foreground">لا يتم إنشاء بيانات افتراضية لملء هذه الشاشة.</p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filteredTenants.map(tenant => (
            <article key={tenant.id} className="rounded-2xl border border-border bg-card p-5 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate font-bold text-foreground">{tenant.name}</h2>
                  <p className="mt-1 font-mono text-xs text-muted-foreground">{tenant.code}</p>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${tenant.status === "active" ? "bg-emerald-500/10 text-emerald-700" : "bg-amber-500/10 text-amber-700"}`}>
                  {tenant.status === "active" ? "الحساب نشط" : "الحساب موقوف"}
                </span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
                <div className="rounded-xl bg-muted/50 p-3">
                  <p className="text-xs text-muted-foreground">الحزمة</p>
                  <p className="mt-1 font-semibold text-foreground">{tenant.plan === "trial" ? "تجريبية" : tenant.plan === "full_platform" ? "كاملة" : tenant.plan}</p>
                </div>
                <div className="rounded-xl bg-muted/50 p-3">
                  <p className="text-xs text-muted-foreground">حزم النشاط</p>
                  <p className="mt-1 font-semibold text-foreground">{tenant.enabledModules.length}</p>
                </div>
              </div>
              <p className="mt-3 text-sm">النشاط: {tenant.activityLabel ?? "لم يُحدد بعد"}</p>
              <p className="mt-2 text-sm">إدخال البيانات التشغيلية: {tenant.dataAdmission?.allowed ? "مسموح" : "ينتظر استكمال متطلبات التفعيل"}</p>
              <p className="mt-1 text-xs text-muted-foreground">حالة الحساب لا تعني جاهزية رفع الصور أو التحليل.</p>
              <button type="button" onClick={() => navigate("/admin/modules?tenantId=" + encodeURIComponent(tenant.id))} className="mt-4 min-h-11 w-full rounded-xl border px-4 py-2 font-semibold">إعداد أدوات هذه المؤسسة</button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
