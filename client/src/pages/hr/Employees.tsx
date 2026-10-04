import { FormEvent, useMemo, useState } from "react";
import {
  AlertCircle,
  Plus,
  RefreshCw,
  Search,
  UserRound,
  X,
} from "lucide-react";
import { trpc } from "@/lib/trpc";

type EmployeeRow = {
  id: number;
  employee_no?: string | null;
  name: string;
  name_en?: string | null;
  job_title?: string | null;
  department?: string | null;
  status?: "active" | "leave" | "terminated" | string | null;
  phone?: string | null;
  email?: string | null;
};

const STATUS_LABELS: Record<string, string> = {
  active: "نشط",
  leave: "إجازة",
  terminated: "منتهي",
};

export default function Employees() {
  const utils = trpc.useUtils();
  const sites = trpc.siteOperations.listSites.useQuery();
  const [siteId, setSiteId] = useState("");
  const [shift, setShift] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"" | "active" | "leave" | "terminated">(
    ""
  );
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    employeeNo: "",
    name: "",
    jobTitle: "",
    department: "",
    phone: "",
    email: "",
  });

  const employeesQuery = trpc.hr.listEmployees.useQuery(
    {
      search: search.trim() || undefined,
      status: status || undefined,
    },
    { retry: 1, staleTime: 15_000 }
  );

  const createEmployee = trpc.hr.createEmployee.useMutation({
    onSuccess: async () => {
      setForm({
        employeeNo: "",
        name: "",
        jobTitle: "",
        department: "",
        phone: "",
        email: "",
      });
      setShowCreate(false);
      await utils.hr.listEmployees.invalidate();
      await utils.hr.getStats.invalidate();
    },
  });

  const employees = useMemo(
    () => (employeesQuery.data ?? []) as EmployeeRow[],
    [employeesQuery.data]
  );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!form.employeeNo.trim() || form.name.trim().length < 2) return;
    createEmployee.mutate({
      ...(siteId ? { siteId: Number(siteId) } : {}),
      ...(shift ? { shift } : {}),
      employeeNo: form.employeeNo.trim(),
      name: form.name.trim(),
      jobTitle: form.jobTitle.trim() || undefined,
      department: form.department.trim() || undefined,
      phone: form.phone.trim() || undefined,
      email: form.email.trim() || undefined,
    });
  };

  return (
    <div className="space-y-5 p-4 md:p-6" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">الموظفون</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            بحث وإضافة ومراجعة موظفي المؤسسة الحالية. تسجيل الموظف لا ينشئ حساب
            دخول أو يمنح صلاحيات.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => employeesQuery.refetch()}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-medium hover:bg-muted"
          >
            <RefreshCw
              className={`h-4 w-4 ${employeesQuery.isFetching ? "animate-spin" : ""}`}
            />
            تحديث
          </button>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-purple-600 px-4 text-sm font-bold text-white hover:bg-purple-700"
          >
            <Plus className="h-4 w-4" />
            إضافة موظف
          </button>
        </div>
      </div>

      <div className="grid gap-3 rounded-2xl border border-border bg-card p-4 md:grid-cols-[1fr_180px]">
        <label className="relative block">
          <Search className="pointer-events-none absolute right-3 top-3.5 h-4 w-4 text-muted-foreground" />
          <input
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder="ابحث بالاسم أو رقم الموظف أو البريد"
            className="min-h-11 w-full rounded-xl border border-input bg-background pr-10 pl-3 text-sm outline-none focus:ring-2 focus:ring-purple-500/30"
          />
        </label>
        <select
          value={status}
          onChange={event => setStatus(event.target.value as typeof status)}
          className="min-h-11 rounded-xl border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-purple-500/30"
          aria-label="حالة الموظف"
        >
          <option value="">كل الحالات</option>
          <option value="active">نشط</option>
          <option value="leave">إجازة</option>
          <option value="terminated">منتهي</option>
        </select>
      </div>

      {employeesQuery.isError ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <AlertCircle className="mx-auto mb-3 h-9 w-9 text-red-600" />
          <p className="font-semibold text-red-800">تعذر تحميل الموظفين</p>
          <p className="mt-1 text-sm text-red-600">
            {employeesQuery.error.message}
          </p>
        </div>
      ) : employeesQuery.isLoading ? (
        <div className="space-y-2">
          {[1, 2, 3, 4].map(item => (
            <div
              key={item}
              className="h-20 animate-pulse rounded-2xl border border-border bg-card"
            />
          ))}
        </div>
      ) : employees.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center">
          <UserRound className="mx-auto mb-3 h-10 w-10 text-muted-foreground/40" />
          <p className="font-semibold text-foreground">لا توجد نتائج</p>
          <p className="mt-1 text-sm text-muted-foreground">
            غيّر البحث أو أضف أول موظف.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-card">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-right text-sm">
              <thead className="bg-muted/60 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">الموظف</th>
                  <th className="px-4 py-3 font-medium">الوظيفة</th>
                  <th className="px-4 py-3 font-medium">القسم</th>
                  <th className="px-4 py-3 font-medium">التواصل</th>
                  <th className="px-4 py-3 font-medium">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {employees.map(employee => (
                  <tr key={employee.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-foreground">
                        {employee.name}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {employee.employee_no || `#${employee.id}`}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {employee.job_title || "—"}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {employee.department || "—"}
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-foreground">{employee.phone || "—"}</p>
                      {employee.email && (
                        <p
                          className="mt-0.5 text-xs text-muted-foreground"
                          dir="ltr"
                        >
                          {employee.email}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-foreground">
                        {STATUS_LABELS[employee.status || ""] ||
                          employee.status ||
                          "غير محدد"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showCreate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={submit}
            className="w-full max-w-xl rounded-2xl border border-border bg-background p-5 shadow-xl"
          >
            <label className="block">
              الموقع
              <select
                className="block w-full rounded border p-2"
                value={siteId}
                onChange={e => setSiteId(e.target.value)}
              >
                <option value="">غير مكتمل</option>
                {sites.data?.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              الوردية
              <input
                maxLength={100}
                className="block w-full rounded border p-2"
                value={shift}
                onChange={e => setShift(e.target.value)}
              />
            </label>
            <div className="mb-5 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">إضافة موظف</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  أدخل الحد الأدنى الآن، ويمكن استكمال البيانات لاحقًا.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg p-2 hover:bg-muted"
                aria-label="إغلاق"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                required
                value={form.employeeNo}
                onChange={event =>
                  setForm(current => ({
                    ...current,
                    employeeNo: event.target.value,
                  }))
                }
                placeholder="رقم الموظف *"
                className="min-h-11 rounded-xl border border-input bg-background px-3 text-sm"
              />
              <input
                required
                minLength={2}
                value={form.name}
                onChange={event =>
                  setForm(current => ({ ...current, name: event.target.value }))
                }
                placeholder="الاسم *"
                className="min-h-11 rounded-xl border border-input bg-background px-3 text-sm"
              />
              <input
                value={form.jobTitle}
                onChange={event =>
                  setForm(current => ({
                    ...current,
                    jobTitle: event.target.value,
                  }))
                }
                placeholder="المسمى الوظيفي"
                className="min-h-11 rounded-xl border border-input bg-background px-3 text-sm"
              />
              <input
                value={form.department}
                onChange={event =>
                  setForm(current => ({
                    ...current,
                    department: event.target.value,
                  }))
                }
                placeholder="القسم"
                className="min-h-11 rounded-xl border border-input bg-background px-3 text-sm"
              />
              <input
                value={form.phone}
                onChange={event =>
                  setForm(current => ({
                    ...current,
                    phone: event.target.value,
                  }))
                }
                placeholder="الجوال"
                className="min-h-11 rounded-xl border border-input bg-background px-3 text-sm"
                dir="ltr"
              />
              <input
                type="email"
                value={form.email}
                onChange={event =>
                  setForm(current => ({
                    ...current,
                    email: event.target.value,
                  }))
                }
                placeholder="البريد الإلكتروني"
                className="min-h-11 rounded-xl border border-input bg-background px-3 text-sm"
                dir="ltr"
              />
            </div>
            {createEmployee.isError && (
              <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">
                {createEmployee.error.message}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="min-h-11 rounded-xl border border-border px-4 text-sm font-medium"
              >
                إلغاء
              </button>
              <button
                disabled={createEmployee.isPending}
                type="submit"
                className="min-h-11 rounded-xl bg-purple-600 px-5 text-sm font-bold text-white disabled:opacity-60"
              >
                {createEmployee.isPending ? "جارٍ الحفظ..." : "حفظ الموظف"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
