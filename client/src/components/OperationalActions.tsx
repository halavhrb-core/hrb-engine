import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Loader2, RefreshCw, Settings2 } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { primaryDestinations, workspaceDestinations, visibleTasks, type WorkspaceTask } from "@/domain/operationalWorkspace";

export default function OperationalActions({ automation = false }: { automation?: boolean }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const modules = trpc.modules.current.useQuery(undefined, { retry: 1 });
  const [advanced, setAdvanced] = useState(false);
  const [search, setSearch] = useState("");
  const config = modules.data;
  const context = { activityTemplate: config?.activityTemplate, enabledModules: config?.enabledModules ?? [], permissions: config?.access.permissions ?? [], role: config?.access.role, isPlatformOwner: config?.access.isPlatformOwner === true };
  const destinations = workspaceDestinations(context);
  const primary = primaryDestinations(context);
  const tasks = useQuery({
    queryKey: ["workspace-automation-tasks", config?.tenant.id, user?.id],
    enabled: Boolean(config && user && !config.access.isPlatformOwner),
    retry: 1,
    queryFn: async (): Promise<WorkspaceTask[]> => {
      const response = await fetch("/api/tasks/automation?limit=200", { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) throw new Error("TASK_LIST_UNAVAILABLE");
      const data = await response.json();
      if (data.ok !== true || !Array.isArray(data.tasks)) throw new Error("INVALID_TASK_RESPONSE");
      return data.tasks;
    },
  });
  const pending = visibleTasks(tasks.data ?? [], destinations.map(item => item.path));
  const shown = pending.filter(task => task.title.includes(search));
  if (modules.isLoading) return <div className="p-8" dir="rtl"><Loader2 className="h-6 w-6 animate-spin" /> جارٍ تحديد أدوات حسابك</div>;
  if (modules.isError || !config) return <div className="p-8" dir="rtl"><p>تعذر تحميل صلاحيات مساحة العمل.</p><button type="button" onClick={() => void modules.refetch()} className="mt-3 rounded-xl border p-3">إعادة المحاولة</button></div>;
  return <main dir="rtl" className="mx-auto max-w-5xl space-y-6 p-4 pb-24 md:p-8">
    <header className="flex flex-wrap items-center justify-between gap-4"><div><h1 className="text-2xl font-bold">{automation ? "أعمال المؤسسة" : "مساحة العمل الموحدة"}</h1><p className="mt-2 text-sm text-muted-foreground">{config.tenant.name}</p></div><button type="button" aria-expanded={advanced} onClick={() => setAdvanced(value => !value)} className="flex min-h-11 items-center gap-2 rounded-xl border px-4"><Settings2 className="h-4 w-4" />{advanced ? "الوضع المبسط" : "خيارات العرض"}</button></header>
    {advanced && <section className="rounded-2xl border p-4"><label className="block text-sm font-medium" htmlFor="task-search">البحث في الأعمال المطلوبة</label><input id="task-search" value={search} onChange={event => setSearch(event.target.value)} className="mt-2 min-h-11 w-full rounded-xl border bg-background px-3" /><p className="mt-3 text-sm text-muted-foreground">تصفية العرض لا تنفذ مهمة ولا تستهلك رصيداً.</p></section>}
    <section className="space-y-3"><h2 className="text-lg font-bold">ابدأ مهمة</h2><div className="grid gap-3 sm:grid-cols-2">{primary.map(item => <button key={item.id} type="button" onClick={() => navigate(item.path)} className="flex min-h-16 items-center gap-3 rounded-2xl border bg-card p-4 text-right hover:bg-muted"><item.icon className="h-6 w-6 text-primary" /><span className="font-semibold">{item.id === "warehouses" ? "إدخال بيانات المستودع أو الموقع" : item.label}</span></button>)}</div>{!primary.length && <p className="text-sm text-muted-foreground">لا توجد مهام مؤسسة متاحة لهذا النطاق. أدوات حسابك تظهر أدناه.</p>}</section>
    {!config.access.isPlatformOwner && <section className="rounded-2xl border bg-card p-5"><div className="flex items-center justify-between gap-3"><h2 className="text-lg font-bold">الأعمال المطلوبة</h2><button type="button" aria-label="تحديث الأعمال" onClick={() => void tasks.refetch()} className="rounded-xl border p-3"><RefreshCw className={tasks.isFetching ? "h-4 w-4 animate-spin" : "h-4 w-4"} /></button></div>{tasks.isPending ? <p className="mt-3">جارٍ قراءة سجل المهام…</p> : tasks.isError ? <p role="alert" className="mt-3">تعذر قراءة سجل المهام. أعد المحاولة؛ لم يتم تنفيذ أي عمل.</p> : <><p className="mt-3 text-sm text-muted-foreground">{pending.length ? pending.length + " مهمة متاحة لحسابك في السجل الحالي" : "لا توجد مهام معلقة متاحة لحسابك في السجل الحالي."}</p><div className="mt-4 space-y-2">{shown.map(task => <button key={task.taskId} type="button" onClick={() => navigate(task.actionTarget)} className="block w-full rounded-xl border p-4 text-right hover:bg-muted"><span className="block font-semibold">{task.title}</span><span className="mt-1 block text-sm text-muted-foreground">{task.status === "IN_PROGRESS" ? "قيد التنفيذ" : "بانتظار المعالجة"} · فتح الإجراء</span></button>)}</div></>}</section>}
    {automation && <section className="rounded-2xl border p-5"><h2 className="font-bold">حالة الأتمتة</h2><div className="mt-3 grid gap-3 sm:grid-cols-2"><div className="rounded-xl bg-muted/50 p-3"><p className="text-xs text-muted-foreground">خطة المؤسسة</p><p className="mt-1 font-black">{config.tenant.plan || "غير محددة"}</p></div><div className="rounded-xl bg-muted/50 p-3"><p className="text-xs text-muted-foreground">مهام متاحة الآن</p><p className="mt-1 font-black">{pending.length}</p></div></div><p className="mt-3 text-xs leading-5 text-muted-foreground">كل مهمة تفتح الإجراء الفعلي المرتبط بها، ولا تُعرض كمنفذة قبل ظهور حالتها في سجل المهام.</p></section>}
    <details className="rounded-2xl border p-5"><summary className="cursor-pointer font-bold">أدوات أخرى متاحة لحسابك</summary><div className="mt-4 grid gap-2 sm:grid-cols-2">{destinations.filter(item => !primary.some(main => main.id === item.id)).map(item => <button key={item.id} type="button" onClick={() => navigate(item.path)} className="min-h-11 rounded-xl border p-3 text-right hover:bg-muted">{item.label}</button>)}</div></details>
  </main>;
}
