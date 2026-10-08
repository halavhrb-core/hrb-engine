import { useEffect, useState } from "react";
import { trpc } from "@/lib/trpc";

export default function Schedule() {
  const projects = trpc.projects.list.useQuery({}, { retry: 1 });
  const [projectId, setProjectId] = useState("");

  useEffect(() => {
    if (!projectId && (projects.data ?? []).length > 0) {
      setProjectId(String((projects.data as any[])[0].id));
    }
  }, [projectId, projects.data]);

  const tasks = trpc.projects.listTasks.useQuery(
    { projectId: Number(projectId || 0) },
    { enabled: Number(projectId) > 0, retry: 1 },
  );

  return (
    <main className="space-y-5 p-4 md:p-6" dir="rtl">
      <header>
        <h1 className="text-2xl font-bold">الجدول الزمني للمشروع</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          يعرض مهام المشروع الحقيقية ومواعيدها والمسؤول عنها.
        </p>
      </header>

      <label className="block max-w-lg text-sm font-medium">
        المشروع
        <select
          value={projectId}
          onChange={(event) => setProjectId(event.target.value)}
          className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3"
        >
          {(projects.data ?? []).length === 0 ? <option value="">لا توجد مشاريع</option> : null}
          {(projects.data ?? []).map((project: any) => (
            <option key={project.id} value={project.id}>{project.name}</option>
          ))}
        </select>
      </label>

      {projects.isLoading || tasks.isLoading ? <p>جارٍ تحميل الجدول…</p> : null}
      {projects.isError || tasks.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
          تعذر تحميل جدول المشروع.
        </div>
      ) : null}

      {!projects.isLoading && !projects.isError && (projects.data ?? []).length === 0 ? (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">
          أنشئ مشروعًا أولًا، ثم أضف مهامه لتظهر هنا.
        </p>
      ) : null}

      {projectId && !tasks.isLoading && !tasks.isError && (tasks.data ?? []).length === 0 ? (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">
          لا توجد مهام مسجلة لهذا المشروع.
        </p>
      ) : null}

      <section className="space-y-3">
        {(tasks.data ?? []).map((task: any) => (
          <article key={task.id} className="grid gap-3 rounded-xl border bg-card p-4 md:grid-cols-[1fr_150px_150px]">
            <div>
              <h2 className="font-bold">{task.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{task.description || "دون وصف"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">المسؤول</p>
              <p className="mt-1 text-sm font-medium">{task.assignee_name || "غير مسند"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">الموعد</p>
              <p className="mt-1 text-sm font-medium">{task.due_date || "غير محدد"}</p>
            </div>
          </article>
        ))}
      </section>
    </main>
  );
}
