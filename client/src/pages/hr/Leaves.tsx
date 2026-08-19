import { FormEvent, useMemo, useState } from "react";
import { AlertCircle, CalendarDays, Check, Plus, RefreshCw, X, XCircle } from "lucide-react";
import { trpc } from "@/lib/trpc";

type LeaveType = "annual" | "sick" | "emergency" | "unpaid";
type LeaveForm = {
  employeeId: string;
  type: LeaveType;
  startDate: string;
  endDate: string;
  reason: string;
};

type LeaveRow = {
  id: number;
  employee_id: number;
  employee_name?: string | null;
  department?: string | null;
  leave_type?: string | null;
  start_date: string | Date;
  end_date: string | Date;
  days: number;
  reason?: string | null;
  status: "pending" | "approved" | "rejected" | string;
};

type EmployeeOption = { id: number; name: string };

const STATUS_LABELS: Record<string, string> = {
  pending: "بانتظار القرار",
  approved: "معتمدة",
  rejected: "مرفوضة",
};

const TYPE_LABELS: Record<string, string> = {
  annual: "سنوية",
  sick: "مرضية",
  unpaid: "بدون راتب",
  emergency: "طارئة",
};

function dateValue(value: string | Date) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("ar-SA", { day: "numeric", month: "short", year: "numeric" });
}

function inclusiveDays(start: string, end: string) {
  if (!start || !end) return 0;
  const startDate = new Date(`${start}T00:00:00Z`);
  const endDate = new Date(`${end}T00:00:00Z`);
  const diff = Math.floor((endDate.getTime() - startDate.getTime()) / 86_400_000) + 1;
  return Number.isFinite(diff) && diff > 0 ? diff : 0;
}

const EMPTY_FORM: LeaveForm = {
  employeeId: "",
  type: "annual",
  startDate: "",
  endDate: "",
  reason: "",
};

export default function Leaves() {
  const utils = trpc.useUtils();
  const [status, setStatus] = useState<"" | "pending" | "approved" | "rejected">("pending");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<LeaveForm>(EMPTY_FORM);

  const employeesQuery = trpc.hr.listEmployees.useQuery({}, { retry: 1, staleTime: 60_000 });
  const leavesQuery = trpc.hr.listLeaves.useQuery(
    { status: status || undefined },
    { retry: 1, staleTime: 10_000 },
  );

  const createLeave = trpc.hr.createLeave.useMutation({
    onSuccess: async () => {
      setShowCreate(false);
      setForm(EMPTY_FORM);
      setStatus("pending");
      await utils.hr.listLeaves.invalidate();
      await utils.hr.getStats.invalidate();
    },
  });

  const approveLeave = trpc.hr.approveLeave.useMutation({
    onSuccess: async () => {
      await utils.hr.listLeaves.invalidate();
      await utils.hr.getStats.invalidate();
    },
  });

  const employees = useMemo(() => (employeesQuery.data ?? []) as EmployeeOption[], [employeesQuery.data]);
  const rows = useMemo(() => (leavesQuery.data ?? []) as LeaveRow[], [leavesQuery.data]);
  const days = inclusiveDays(form.startDate, form.endDate);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!form.employeeId || days < 1) return;
    createLeave.mutate({
      employeeId: Number(form.employeeId),
      type: form.type,
      startDate: form.startDate,
      endDate: form.endDate,
      days,
      reason: form.reason.trim() || undefined,
    });
  };

  const decide = (id: number, action: "approve" | "reject") => {
    if (approveLeave.isPending) return;
    approveLeave.mutate({ id, action });
  };

  return (
    <div className="space-y-5 p-4 md:p-6" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">الإجازات</h1>
          <p className="mt-1 text-sm text-muted-foreground">إنشاء الطلبات واعتمادها من شاشة واحدة.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => leavesQuery.refetch()} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-medium hover:bg-muted">
            <RefreshCw className={`h-4 w-4 ${leavesQuery.isFetching ? "animate-spin" : ""}`} />
            تحديث
          </button>
          <button type="button" onClick={() => setShowCreate(true)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-purple-600 px-4 text-sm font-bold text-white hover:bg-purple-700">
            <Plus className="h-4 w-4" />
            طلب إجازة
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 rounded-2xl border border-border bg-card p-3">
        {([
          ["pending", "بانتظار القرار"],
          ["approved", "المعتمدة"],
          ["rejected", "المرفوضة"],
          ["", "الكل"],
        ] as const).map(([value, label]) => (
          <button
            key={value || "all"}
            type="button"
            onClick={() => setStatus(value)}
            className={`min-h-10 rounded-xl px-4 text-sm font-medium transition ${status === value ? "bg-purple-600 text-white" : "bg-muted text-muted-foreground hover:text-foreground"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {leavesQuery.isError ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <AlertCircle className="mx-auto mb-3 h-9 w-9 text-red-600" />
          <p className="font-semibold text-red-800">تعذر تحميل طلبات الإجازة</p>
          <p className="mt-1 text-sm text-red-600">{leavesQuery.error.message}</p>
        </div>
      ) : leavesQuery.isLoading ? (
        <div className="space-y-3">{[1, 2, 3].map(item => <div key={item} className="h-32 animate-pulse rounded-2xl border border-border bg-card" />)}</div>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center">
          <CalendarDays className="mx-auto mb-3 h-10 w-10 text-muted-foreground/40" />
          <p className="font-semibold text-foreground">لا توجد طلبات في هذه الحالة</p>
          <p className="mt-1 text-sm text-muted-foreground">يمكن إنشاء طلب جديد أو تغيير عامل التصفية.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map(row => (
            <article key={row.id} className="rounded-2xl border border-border bg-card p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-bold text-foreground">{row.employee_name || `موظف #${row.employee_id}`}</h2>
                    <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium">{STATUS_LABELS[row.status] || row.status}</span>
                    <span className="rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground">{TYPE_LABELS[row.leave_type || ""] || row.leave_type || "إجازة"}</span>
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {dateValue(row.start_date)} ← {dateValue(row.end_date)} · {row.days} يوم
                  </p>
                  {row.department && <p className="mt-1 text-xs text-muted-foreground">القسم: {row.department}</p>}
                  {row.reason && <p className="mt-3 rounded-xl bg-muted/50 p-3 text-sm text-foreground">{row.reason}</p>}
                </div>
                {row.status === "pending" && (
                  <div className="flex shrink-0 gap-2">
                    <button type="button" onClick={() => decide(row.id, "approve")} disabled={approveLeave.isPending} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-sm font-bold text-white disabled:opacity-60">
                      <Check className="h-4 w-4" />اعتماد
                    </button>
                    <button type="button" onClick={() => decide(row.id, "reject")} disabled={approveLeave.isPending} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 text-sm font-bold text-red-700 disabled:opacity-60">
                      <XCircle className="h-4 w-4" />رفض
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {approveLeave.isError && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{approveLeave.error.message}</p>}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <form onSubmit={submit} className="w-full max-w-xl rounded-2xl border border-border bg-background p-5 shadow-xl">
            <div className="mb-5 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">طلب إجازة جديد</h2>
                <p className="mt-1 text-xs text-muted-foreground">يُحسب عدد الأيام تلقائيًا من تاريخ البداية والنهاية.</p>
              </div>
              <button type="button" onClick={() => setShowCreate(false)} className="rounded-lg p-2 hover:bg-muted" aria-label="إغلاق"><X className="h-4 w-4" /></button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <select required value={form.employeeId} onChange={event => setForm(current => ({ ...current, employeeId: event.target.value }))} className="min-h-11 rounded-xl border border-input bg-background px-3 text-sm">
                <option value="">اختر الموظف *</option>
                {employees.map(employee => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
              </select>
              <select value={form.type} onChange={event => setForm(current => ({ ...current, type: event.target.value as LeaveType }))} className="min-h-11 rounded-xl border border-input bg-background px-3 text-sm">
                <option value="annual">سنوية</option><option value="sick">مرضية</option><option value="emergency">طارئة</option><option value="unpaid">بدون راتب</option>
              </select>
              <label className="space-y-1 text-xs text-muted-foreground"><span>من *</span><input required type="date" value={form.startDate} onChange={event => setForm(current => ({ ...current, startDate: event.target.value }))} className="min-h-11 w-full rounded-xl border border-input bg-background px-3 text-sm" /></label>
              <label className="space-y-1 text-xs text-muted-foreground"><span>إلى *</span><input required min={form.startDate || undefined} type="date" value={form.endDate} onChange={event => setForm(current => ({ ...current, endDate: event.target.value }))} className="min-h-11 w-full rounded-xl border border-input bg-background px-3 text-sm" /></label>
            </div>
            <div className="mt-3 rounded-xl bg-muted/50 p-3 text-sm">المدة المحسوبة: <strong>{days || 0}</strong> يوم</div>
            <textarea value={form.reason} onChange={event => setForm(current => ({ ...current, reason: event.target.value }))} placeholder="سبب الإجازة (اختياري)" className="mt-3 min-h-24 w-full rounded-xl border border-input bg-background p-3 text-sm" />
            {createLeave.isError && <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{createLeave.error.message}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setShowCreate(false)} className="min-h-11 rounded-xl border border-border px-4 text-sm font-medium">إلغاء</button>
              <button disabled={createLeave.isPending || days < 1} type="submit" className="min-h-11 rounded-xl bg-purple-600 px-5 text-sm font-bold text-white disabled:opacity-60">{createLeave.isPending ? "جارٍ الحفظ..." : "إرسال الطلب"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
