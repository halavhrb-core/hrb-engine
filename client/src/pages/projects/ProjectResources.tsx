import { useEffect, useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";

export default function ProjectResources() {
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

  const resources = useMemo(() => {
    const map = new Map<string, { id: string; name: string; tasks: number; open: number }>();
    for (const task of tasks.data ?? []) {
      const name = String((task as any).assignee_name || "غير مسند");
      const id = (task as any).assigned_to == null ? "unassigned" : "employee:" + String((task as any).assigned_to);
      const current = map.get(id) ?? { id, name, tasks: 0, open: 0 };
      current.tasks += 1;
      if (!["done", "completed"].includes(String((task as any).status))) current.open += 1;
      map.set(id, current);
    }
    return Array.from(map.values()).sort((a, b) => b.tasks - a.tasks);
  }, [tasks.data]);

  return (
    <main className="space-y-5 p-4 md:p-6" dir="rtl">
      <header>
        <h1 className="text-2xl font-bold">موارد المشروع</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          يعرض الموظفين المسندة لهم مهام فعلية داخل المشروع وعدد المهام المفتوحة.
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

      {projects.isLoading || tasks.isLoading ? <p>جارٍ تحميل الموارد…</p> : null}
      {projects.isError || tasks.isError ? <p className="text-red-700">تعذر تحميل موارد المشروع.</p> : null}

      {!projects.isLoading && !projects.isError && (projects.data ?? []).length === 0 ? (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">
          أنشئ مشروعًا أولًا ثم أضف المهام والموظفين المسندين لها.
        </p>
      ) : null}

      {projectId && !tasks.isLoading && !tasks.isError && resources.length === 0 ? (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">
          لا توجد مهام أو موارد مسندة لهذا المشروع.
        </p>
      ) : null}

      <section className="grid gap-3 md:grid-cols-2">
        {resources.map((resource) => (
          <article key={resource.id} className="rounded-xl border bg-card p-4">
            <h2 className="font-bold">{resource.name}</h2>
            <div className="mt-3 flex gap-4 text-sm text-muted-foreground">
              <span>إجمالي المهام: {resource.tasks}</span>
              <span>المفتوحة: {resource.open}</span>
            </div>
          </article>
        ))}
      </section>
    </main>
  );
}
