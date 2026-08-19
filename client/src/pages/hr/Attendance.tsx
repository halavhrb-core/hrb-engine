import { FormEvent, useMemo, useState } from "react";
import { AlertCircle, CalendarDays, CheckCircle2, Clock3, Plus, RefreshCw, X } from "lucide-react";
import { trpc } from "@/lib/trpc";

type AttendanceStatus = "present" | "late" | "absent" | "leave";
type AttendanceForm = {
  employeeId: string;
  date: string;
  checkIn: string;
  checkOut: string;
  status: AttendanceStatus;
  notes: string;
};

type AttendanceRow = {
  id: number;
  employee_id: number;
  employee_name?: string | null;
  department?: string | null;
  date: string | Date;
  check_in?: string | Date | null;
  check_out?: string | Date | null;
  status?: string | null;
  notes?: string | null;
};

type EmployeeOption = { id: number; name: string; department?: string | null };

const STATUS_LABELS: Record<string, string> = {
  present: "حاضر",
  absent: "غائب",
  late: "متأخر",
  leave: "إجازة",
};

function localDateString() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function timeLabel(value: string | Date | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString("ar-SA", { hour: "2-digit", minute: "2-digit" });
}

function dateLabel(value: string | Date) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("ar-SA", { day: "numeric", month: "short", year: "numeric" });
}

function toIso(date: string, time: string) {
  if (!date || !time) return undefined;
  const value = new Date(`${date}T${time}:00`);
  return Number.isNaN(value.getTime()) ? undefined : value.toISOString();
}

export default function Attendance() {
  const utils = trpc.useUtils();
  const [date, setDate] = useState(localDateString());
  const [employeeId, setEmployeeId] = useState("");
  const [showRecord, setShowRecord] = useState(false);
  const [form, setForm] = useState<AttendanceForm>({
    employeeId: "",
    date: localDateString(),
    checkIn: "08:00",
    checkOut: "",
    status: "present",
    notes: "",
  });

  const employeesQuery = trpc.hr.listEmployees.useQuery({}, { retry: 1, staleTime: 60_000 });
  const attendanceQuery = trpc.hr.listAttendance.useQuery(
    {
      date: date || undefined,
      employeeId: employeeId ? Number(employeeId) : undefined,
    },
    { retry: 1, staleTime: 10_000 },
  );

  const recordAttendance = trpc.hr.recordAttendance.useMutation({
    onSuccess: async () => {
      setShowRecord(false);
      await utils.hr.listAttendance.invalidate();
    },
  });

  const employees = useMemo(() => (employeesQuery.data ?? []) as EmployeeOption[], [employeesQuery.data]);
  const rows = useMemo(() => (attendanceQuery.data ?? []) as AttendanceRow[], [attendanceQuery.data]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!form.employeeId || !form.date) return;
    recordAttendance.mutate({
      employeeId: Number(form.employeeId),
      date: form.date,
      checkIn: toIso(form.date, form.checkIn),
      checkOut: toIso(form.date, form.checkOut),
      status: form.status,
      notes: form.notes.trim() || undefined,
    });
  };

  return (
    <div className="space-y-5 p-4 md:p-6" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">الحضور والانصراف</h1>
          <p className="mt-1 text-sm text-muted-foreground">سجل يومي مباشر مع تحديث آمن لنفس الموظف واليوم.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => attendanceQuery.refetch()} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-medium hover:bg-muted">
            <RefreshCw className={`h-4 w-4 ${attendanceQuery.isFetching ? "animate-spin" : ""}`} />
            تحديث
          </button>
          <button type="button" onClick={() => setShowRecord(true)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-purple-600 px-4 text-sm font-bold text-white hover:bg-purple-700">
            <Plus className="h-4 w-4" />
            تسجيل حضور
          </button>
        </div>
      </div>

      <div className="grid gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-2">
        <label className="space-y-1 text-xs font-medium text-muted-foreground">
          <span>التاريخ</span>
          <input type="date" value={date} onChange={event => setDate(event.target.value)} className="min-h-11 w-full rounded-xl border border-input bg-background px-3 text-sm text-foreground" />
        </label>
        <label className="space-y-1 text-xs font-medium text-muted-foreground">
          <span>الموظف</span>
          <select value={employeeId} onChange={event => setEmployeeId(event.target.value)} className="min-h-11 w-full rounded-xl border border-input bg-background px-3 text-sm text-foreground">
            <option value="">كل الموظفين</option>
            {employees.map(employee => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
          </select>
        </label>
      </div>

      {attendanceQuery.isError ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <AlertCircle className="mx-auto mb-3 h-9 w-9 text-red-600" />
          <p className="font-semibold text-red-800">تعذر تحميل سجل الحضور</p>
          <p className="mt-1 text-sm text-red-600">{attendanceQuery.error.message}</p>
        </div>
      ) : attendanceQuery.isLoading ? (
        <div className="grid gap-3 md:grid-cols-2">{[1, 2, 3, 4].map(item => <div key={item} className="h-28 animate-pulse rounded-2xl border border-border bg-card" />)}</div>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center">
          <CalendarDays className="mx-auto mb-3 h-10 w-10 text-muted-foreground/40" />
          <p className="font-semibold text-foreground">لا توجد سجلات مطابقة</p>
          <p className="mt-1 text-sm text-muted-foreground">سجل الحضور أو غيّر التاريخ والموظف.</p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {rows.map(row => (
            <article key={row.id} className="rounded-2xl border border-border bg-card p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-bold text-foreground">{row.employee_name || `موظف #${row.employee_id}`}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{row.department || "بدون قسم"} · {dateLabel(row.date)}</p>
                </div>
                <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium">{STATUS_LABELS[row.status || ""] || row.status || "غير محدد"}</span>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
                <div className="rounded-xl bg-muted/50 p-3">
                  <p className="flex items-center gap-1 text-xs text-muted-foreground"><CheckCircle2 className="h-3.5 w-3.5" />دخول</p>
                  <p className="mt-1 font-semibold">{timeLabel(row.check_in)}</p>
                </div>
                <div className="rounded-xl bg-muted/50 p-3">
                  <p className="flex items-center gap-1 text-xs text-muted-foreground"><Clock3 className="h-3.5 w-3.5" />خروج</p>
                  <p className="mt-1 font-semibold">{timeLabel(row.check_out)}</p>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {showRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <form onSubmit={submit} className="w-full max-w-xl rounded-2xl border border-border bg-background p-5 shadow-xl">
            <div className="mb-5 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">تسجيل الحضور</h2>
                <p className="mt-1 text-xs text-muted-foreground">إعادة الحفظ لنفس الموظف واليوم تحدّث السجل بدل إنشاء نسخة مكررة.</p>
              </div>
              <button type="button" onClick={() => setShowRecord(false)} className="rounded-lg p-2 hover:bg-muted" aria-label="إغلاق"><X className="h-4 w-4" /></button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <select required value={form.employeeId} onChange={event => setForm(current => ({ ...current, employeeId: event.target.value }))} className="min-h-11 rounded-xl border border-input bg-background px-3 text-sm">
                <option value="">اختر الموظف *</option>
                {employees.map(employee => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
              </select>
              <input required type="date" value={form.date} onChange={event => setForm(current => ({ ...current, date: event.target.value }))} className="min-h-11 rounded-xl border border-input bg-background px-3 text-sm" />
              <label className="space-y-1 text-xs text-muted-foreground"><span>وقت الدخول</span><input type="time" value={form.checkIn} onChange={event => setForm(current => ({ ...current, checkIn: event.target.value }))} className="min-h-11 w-full rounded-xl border border-input bg-background px-3 text-sm" /></label>
              <label className="space-y-1 text-xs text-muted-foreground"><span>وقت الخروج</span><input type="time" value={form.checkOut} onChange={event => setForm(current => ({ ...current, checkOut: event.target.value }))} className="min-h-11 w-full rounded-xl border border-input bg-background px-3 text-sm" /></label>
              <select value={form.status} onChange={event => setForm(current => ({ ...current, status: event.target.value as AttendanceStatus }))} className="min-h-11 rounded-xl border border-input bg-background px-3 text-sm">
                <option value="present">حاضر</option><option value="late">متأخر</option><option value="absent">غائب</option><option value="leave">إجازة</option>
              </select>
              <input value={form.notes} onChange={event => setForm(current => ({ ...current, notes: event.target.value }))} placeholder="ملاحظة اختيارية" className="min-h-11 rounded-xl border border-input bg-background px-3 text-sm" />
            </div>
            {recordAttendance.isError && <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{recordAttendance.error.message}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setShowRecord(false)} className="min-h-11 rounded-xl border border-border px-4 text-sm font-medium">إلغاء</button>
              <button disabled={recordAttendance.isPending} type="submit" className="min-h-11 rounded-xl bg-purple-600 px-5 text-sm font-bold text-white disabled:opacity-60">{recordAttendance.isPending ? "جارٍ الحفظ..." : "حفظ"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
