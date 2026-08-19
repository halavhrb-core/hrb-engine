import { AlertCircle, RefreshCw, WalletCards } from "lucide-react";
import { trpc } from "@/lib/trpc";

type EmployeeSalaryRow = {
  id: number;
  employee_no?: string | null;
  name: string;
  job_title?: string | null;
  department?: string | null;
  salary?: string | number | null;
  status?: string | null;
};

function money(value: unknown) {
  const amount = Number(value ?? 0);
  return new Intl.NumberFormat("ar-SA", {
    style: "currency",
    currency: "SAR",
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export default function Payroll() {
  const statsQuery = trpc.hr.getStats.useQuery(undefined, { retry: 1, staleTime: 30_000 });
  const employeesQuery = trpc.hr.listEmployees.useQuery({}, { retry: 1, staleTime: 30_000 });
  const employees = (employeesQuery.data ?? []) as EmployeeSalaryRow[];

  const refresh = async () => {
    await Promise.all([statsQuery.refetch(), employeesQuery.refetch()]);
  };

  const hasError = statsQuery.isError || employeesQuery.isError;
  const errorMessage = statsQuery.error?.message || employeesQuery.error?.message;

  return (
    <div className="space-y-5 p-4 md:p-6" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-foreground">
            <WalletCards className="h-6 w-6 text-purple-600" />
            الرواتب المسجلة
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            عرض الرواتب الأساسية المحفوظة للموظفين. لا ينفّذ تحويلًا بنكيًا أو مسير صرف من هذه الشاشة.
          </p>
        </div>
        <button type="button" onClick={refresh} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-medium hover:bg-muted">
          <RefreshCw className={`h-4 w-4 ${statsQuery.isFetching || employeesQuery.isFetching ? "animate-spin" : ""}`} />
          تحديث
        </button>
      </div>

      {hasError ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <AlertCircle className="mx-auto mb-3 h-9 w-9 text-red-600" />
          <p className="font-semibold text-red-800">تعذر تحميل بيانات الرواتب</p>
          <p className="mt-1 text-sm text-red-600">{errorMessage}</p>
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
              <p className="text-xs text-muted-foreground">إجمالي الموظفين</p>
              <p className="mt-2 text-2xl font-bold">{statsQuery.data?.total ?? 0}</p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
              <p className="text-xs text-muted-foreground">الموظفون النشطون</p>
              <p className="mt-2 text-2xl font-bold">{statsQuery.data?.active ?? 0}</p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
              <p className="text-xs text-muted-foreground">إجمالي الرواتب الأساسية</p>
              <p className="mt-2 text-2xl font-bold">{money(statsQuery.data?.total_payroll)}</p>
            </div>
          </div>

          {employeesQuery.isLoading ? (
            <div className="space-y-2">{[1, 2, 3, 4].map(item => <div key={item} className="h-16 animate-pulse rounded-2xl border border-border bg-card" />)}</div>
          ) : employees.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center text-sm text-muted-foreground">لا توجد بيانات موظفين لعرضها.</div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-border bg-card">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-right text-sm">
                  <thead className="bg-muted/60 text-xs text-muted-foreground">
                    <tr><th className="px-4 py-3 font-medium">الموظف</th><th className="px-4 py-3 font-medium">الوظيفة</th><th className="px-4 py-3 font-medium">القسم</th><th className="px-4 py-3 font-medium">الراتب الأساسي</th><th className="px-4 py-3 font-medium">الحالة</th></tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {employees.map(employee => (
                      <tr key={employee.id} className="hover:bg-muted/30">
                        <td className="px-4 py-3"><p className="font-semibold">{employee.name}</p><p className="mt-0.5 text-xs text-muted-foreground">{employee.employee_no || `#${employee.id}`}</p></td>
                        <td className="px-4 py-3 text-muted-foreground">{employee.job_title || "—"}</td>
                        <td className="px-4 py-3 text-muted-foreground">{employee.department || "—"}</td>
                        <td className="px-4 py-3 font-semibold">{money(employee.salary)}</td>
                        <td className="px-4 py-3"><span className="rounded-full bg-muted px-2.5 py-1 text-xs">{employee.status || "غير محدد"}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
