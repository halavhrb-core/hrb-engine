import { AlertCircle, CalendarCheck, Clock3, RefreshCw, Users, WalletCards } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { trpc } from "@/lib/trpc";

function formatMoney(value: number) {
  return new Intl.NumberFormat("ar-SA", {
    style: "currency",
    currency: "SAR",
    maximumFractionDigits: 0,
  }).format(value);
}

export default function HRDashboard() {
  const navigate = useNavigate();
  const statsQuery = trpc.hr.getStats.useQuery(undefined, {
    retry: 1,
    staleTime: 30_000,
  });

  if (statsQuery.isLoading) {
    return (
      <div className="space-y-4 p-4 md:p-6" dir="rtl">
        <div className="h-8 w-48 animate-pulse rounded-lg bg-muted" />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map(item => (
            <div key={item} className="h-28 animate-pulse rounded-2xl border border-border bg-card" />
          ))}
        </div>
      </div>
    );
  }

  if (statsQuery.isError) {
    return (
      <div className="space-y-4 p-4 md:p-6" dir="rtl">
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Users className="h-6 w-6 text-purple-600" />
          الموارد البشرية
        </h1>
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <AlertCircle className="mx-auto mb-3 h-9 w-9 text-red-600" />
          <p className="font-semibold text-red-800">تعذر تحميل مؤشرات الموارد البشرية</p>
          <p className="mt-1 text-sm text-red-600">{statsQuery.error.message}</p>
          <button
            type="button"
            onClick={() => statsQuery.refetch()}
            className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white"
          >
            <RefreshCw className="h-4 w-4" />
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  }

  const stats = statsQuery.data ?? {
    total: 0,
    active: 0,
    total_payroll: 0,
    departments: 0,
    pending_leaves: 0,
  };

  const cards = [
    { label: "إجمالي الموظفين", value: String(stats.total), icon: Users },
    { label: "الموظفون النشطون", value: String(stats.active), icon: Clock3 },
    { label: "الأقسام", value: String(stats.departments), icon: CalendarCheck },
    { label: "إجمالي الرواتب المسجلة", value: formatMoney(stats.total_payroll), icon: WalletCards },
  ];

  const quickActions = [
    { label: "إدارة الموظفين", path: "/hr/employees", detail: `${stats.total} سجل` },
    { label: "الحضور اليومي", path: "/hr/attendance", detail: "تسجيل ومراجعة" },
    { label: "طلبات الإجازة", path: "/hr/leaves", detail: `${stats.pending_leaves} بانتظار القرار` },
  ];

  return (
    <div className="space-y-6 p-4 md:p-6" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <Users className="h-6 w-6 text-purple-600" />
            الموارد البشرية
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            نظرة تشغيلية مباشرة من بيانات المؤسسة الحالية.
          </p>
        </div>
        <button
          type="button"
          onClick={() => statsQuery.refetch()}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-muted"
        >
          <RefreshCw className="h-4 w-4" />
          تحديث
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(card => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="rounded-2xl border border-border bg-card p-4 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">{card.label}</p>
                  <p className="mt-2 text-2xl font-bold text-foreground">{card.value}</p>
                </div>
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-purple-500/10 text-purple-700">
                  <Icon className="h-5 w-5" />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <section>
        <h2 className="mb-3 text-sm font-bold text-foreground">أسرع مسارات العمل</h2>
        <div className="grid gap-3 md:grid-cols-3">
          {quickActions.map(action => (
            <button
              key={action.path}
              type="button"
              onClick={() => navigate(action.path)}
              className="min-h-24 rounded-2xl border border-border bg-card p-4 text-right shadow-sm transition hover:-translate-y-0.5 hover:border-purple-500/40 hover:shadow-md"
            >
              <span className="block font-semibold text-foreground">{action.label}</span>
              <span className="mt-1 block text-sm text-muted-foreground">{action.detail}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
