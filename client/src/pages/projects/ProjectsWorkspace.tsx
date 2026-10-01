import { FormEvent, useMemo, useState } from "react";
import { BarChart3, CalendarDays, FolderOpen, Plus, RefreshCw, Search, WalletCards, X } from "lucide-react";
import { trpc } from "@/lib/trpc";

type Mode = "dashboard" | "list";

type ProjectRow = {
  id: number;
  name: string;
  description?: string | null;
  status: string;
  start_date?: string | Date | null;
  end_date?: string | Date | null;
  budget?: number | string | null;
  spent?: number | string | null;
  progress?: number | string | null;
  manager?: string | null;
};

type ProjectForm = {
  name: string;
  description: string;
  budget: string;
  startDate: string;
  endDate: string;
  manager: string;
};

const EMPTY_FORM: ProjectForm = {
  name: "",
  description: "",
  budget: "",
  startDate: "",
  endDate: "",
  manager: "",
};

function money(value: unknown) {
  const amount = Number(value ?? 0);
  return new Intl.NumberFormat("ar-SA", {
    style: "currency",
    currency: "SAR",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

function dateLabel(value: string | Date | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString("ar-SA");
}

function statusLabel(status: string) {
  const labels: Record<string, string> = {
    active: "نشط",
    completed: "مكتمل",
    on_hold: "متوقف",
    cancelled: "ملغي",
  };
  return labels[status] ?? status;
}

export default function ProjectsWorkspace({ mode }: { mode: Mode }) {
  const utils = trpc.useUtils();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState<ProjectForm>(EMPTY_FORM);

  const statsQuery = trpc.projects.getStats.useQuery(undefined, {
    retry: 1,
    staleTime: 15_000,
  });
  const projectsQuery = trpc.projects.list.useQuery(
    {
      search: search.trim() || undefined,
      status: status || undefined,
    },
    {
      retry: 1,
      staleTime: 10_000,
    },
  );

  const createProject = trpc.projects.create.useMutation({
    onSuccess: async () => {
      setShowCreate(false);
      setForm(EMPTY_FORM);
      await Promise.all([
        utils.projects.list.invalidate(),
        utils.projects.getStats.invalidate(),
      ]);
    },
  });

  const rows = useMemo(
    () => (projectsQuery.data ?? []) as ProjectRow[],
    [projectsQuery.data],
  );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const budget = form.budget ? Number(form.budget) : undefined;
    createProject.mutate({
      name: form.name.trim(),
      description: form.description.trim() || undefined,
      budget: Number.isFinite(budget) ? budget : undefined,
      startDate: form.startDate || undefined,
      endDate: form.endDate || undefined,
      manager: form.manager.trim() || undefined,
    });
  };

  const refresh = async () => {
    await Promise.all([projectsQuery.refetch(), statsQuery.refetch()]);
  };

  const stats = statsQuery.data;

  return (
    <div className="space-y-5 p-4 md:p-6" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold">
            <FolderOpen className="h-6 w-6 text-blue-600" />
            {mode === "dashboard" ? "المقاولات والمشاريع" : "المشاريع"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            بيانات المشاريع الفعلية داخل مؤسستك، مع عزل المستأجر والصلاحيات من الخادم.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={refresh}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-medium hover:bg-muted"
          >
            <RefreshCw className={`h-4 w-4 ${projectsQuery.isFetching || statsQuery.isFetching ? "animate-spin" : ""}`} />
            تحديث
          </button>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            مشروع جديد
          </button>
        </div>
      </div>

      {mode === "dashboard" && (
        statsQuery.isLoading && !stats ? (
          <section className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground shadow-sm">
            جارٍ تحميل مؤشرات المشاريع...
          </section>
        ) : statsQuery.isError || !stats ? (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 shadow-sm">
            <span>تعذر تحميل ملخص المشاريع الآن؛ قائمة المشاريع أدناه لم تُستبدل بقيم صفرية.</span>
            <button
              type="button"
              onClick={() => statsQuery.refetch()}
              className="min-h-10 rounded-xl border border-amber-400 bg-white px-3 font-medium hover:bg-amber-100"
            >
              إعادة المحاولة
            </button>
          </section>
        ) : (
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
              <p className="text-xs text-muted-foreground">إجمالي المشاريع</p>
              <p className="mt-2 text-2xl font-bold">{stats.total}</p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
              <p className="text-xs text-muted-foreground">النشطة</p>
              <p className="mt-2 text-2xl font-bold">{stats.active}</p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
              <p className="text-xs text-muted-foreground">الميزانية</p>
              <p className="mt-2 text-lg font-bold">{money(stats.totalBudget)}</p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
              <p className="text-xs text-muted-foreground">متوسط الإنجاز</p>
              <p className="mt-2 text-2xl font-bold">{Math.round(Number(stats.avgProgress))}%</p>
            </div>
          </section>
        )
      )}

      <section className="flex flex-wrap gap-2 rounded-2xl border border-border bg-card p-3">
        <label className="relative min-w-[220px] flex-1">
          <Search className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder="بحث باسم المشروع..."
            className="min-h-11 w-full rounded-xl border border-input bg-background pr-9 pl-3 text-sm"
          />
        </label>
        <select
          value={status}
          onChange={event => setStatus(event.target.value)}
          className="min-h-11 rounded-xl border border-input bg-background px-3 text-sm"
        >
          <option value="">كل الحالات</option>
          <option value="active">نشط</option>
          <option value="completed">مكتمل</option>
          <option value="on_hold">متوقف</option>
          <option value="cancelled">ملغي</option>
        </select>
      </section>

      {projectsQuery.isError ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-sm text-red-700">
          تعذر تحميل المشاريع: {projectsQuery.error.message}
        </div>
      ) : projectsQuery.isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(item => (
            <div key={item} className="h-28 animate-pulse rounded-2xl border border-border bg-card" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center">
          <FolderOpen className="mx-auto mb-3 h-10 w-10 text-muted-foreground/40" />
          <p className="font-semibold">لا توجد مشاريع مطابقة</p>
          <p className="mt-1 text-sm text-muted-foreground">
            أنشئ أول مشروع أو غيّر البحث وحالة التصفية.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {rows.map(project => {
            const progress = Math.max(0, Math.min(100, Number(project.progress ?? 0)));
            return (
              <article key={project.id} className="rounded-2xl border border-border bg-card p-5 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate font-bold">{project.name}</h2>
                    <p className="mt-1 text-xs text-muted-foreground">{statusLabel(project.status)}</p>
                  </div>
                  <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold">
                    {Math.round(progress)}%
                  </span>
                </div>
                {project.description && (
                  <p className="mt-3 line-clamp-2 text-sm text-muted-foreground">{project.description}</p>
                )}
                <div className="mt-4 h-2 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-blue-600" style={{ width: `${progress}%` }} />
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl bg-muted/50 p-3">
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <WalletCards className="h-3.5 w-3.5" />
                      الميزانية
                    </div>
                    <p className="mt-1 font-bold">{money(project.budget)}</p>
                  </div>
                  <div className="rounded-xl bg-muted/50 p-3">
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <BarChart3 className="h-3.5 w-3.5" />
                      المصروف
                    </div>
                    <p className="mt-1 font-bold">{money(project.spent)}</p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays className="h-3.5 w-3.5" />
                    {dateLabel(project.start_date)} — {dateLabel(project.end_date)}
                  </span>
                  {project.manager && <span>المدير: {project.manager}</span>}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <form onSubmit={submit} className="w-full max-w-2xl rounded-2xl border border-border bg-background p-5 shadow-xl">
            <div className="mb-5 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold">مشروع جديد</h2>
                <p className="mt-1 text-xs text-muted-foreground">يُحفظ المشروع داخل المستأجر الحالي فقط.</p>
              </div>
              <button type="button" onClick={() => setShowCreate(false)} className="rounded-lg p-2 hover:bg-muted" aria-label="إغلاق">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                required
                minLength={2}
                value={form.name}
                onChange={event => setForm(current => ({ ...current, name: event.target.value }))}
                placeholder="اسم المشروع *"
                className="min-h-11 rounded-xl border border-input bg-background px-3 text-sm sm:col-span-2"
              />
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.budget}
                onChange={event => setForm(current => ({ ...current, budget: event.target.value }))}
                placeholder="الميزانية"
                className="min-h-11 rounded-xl border border-input bg-background px-3 text-sm"
              />
              <input
                value={form.manager}
                onChange={event => setForm(current => ({ ...current, manager: event.target.value }))}
                placeholder="مدير المشروع"
                className="min-h-11 rounded-xl border border-input bg-background px-3 text-sm"
              />
              <label className="space-y-1 text-xs text-muted-foreground">
                <span>تاريخ البداية</span>
                <input
                  type="date"
                  value={form.startDate}
                  onChange={event => setForm(current => ({ ...current, startDate: event.target.value }))}
                  className="min-h-11 w-full rounded-xl border border-input bg-background px-3 text-sm"
                />
              </label>
              <label className="space-y-1 text-xs text-muted-foreground">
                <span>تاريخ النهاية</span>
                <input
                  type="date"
                  min={form.startDate || undefined}
                  value={form.endDate}
                  onChange={event => setForm(current => ({ ...current, endDate: event.target.value }))}
                  className="min-h-11 w-full rounded-xl border border-input bg-background px-3 text-sm"
                />
              </label>
              <textarea
                value={form.description}
                onChange={event => setForm(current => ({ ...current, description: event.target.value }))}
                placeholder="وصف المشروع"
                className="min-h-24 rounded-xl border border-input bg-background p-3 text-sm sm:col-span-2"
              />
            </div>
            {createProject.isError && (
              <p className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{createProject.error.message}</p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setShowCreate(false)} className="min-h-11 rounded-xl border border-border px-4 text-sm font-medium">
                إلغاء
              </button>
              <button
                disabled={createProject.isPending || form.name.trim().length < 2}
                type="submit"
                className="min-h-11 rounded-xl bg-blue-600 px-5 text-sm font-bold text-white disabled:opacity-60"
              >
                {createProject.isPending ? "جارٍ الحفظ..." : "حفظ المشروع"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
