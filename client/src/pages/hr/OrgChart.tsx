import { useMemo } from "react";
import { trpc } from "@/lib/trpc";

export default function OrgChart() {
  const query = trpc.hr.listEmployees.useQuery({}, { retry: 1 });

  const groups = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const employee of query.data ?? []) {
      const department = String((employee as any).department || "دون قسم");
      const list = map.get(department) ?? [];
      list.push(employee);
      map.set(department, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0], "ar"));
  }, [query.data]);

  return (
    <main className="space-y-5 p-4 md:p-6" dir="rtl">
      <header>
        <h1 className="text-2xl font-bold">الهيكل التنظيمي</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          مبني مباشرة من الأقسام والمسميات الوظيفية المسجلة للموظفين.
        </p>
      </header>

      {query.isLoading ? <p>جارٍ إعداد الهيكل…</p> : null}
      {query.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
          تعذر قراءة الموظفين.
          <button className="mr-3 underline" onClick={() => query.refetch()}>إعادة المحاولة</button>
        </div>
      ) : null}

      {!query.isLoading && !query.isError && groups.length === 0 ? (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">
          لم تُسجل أقسام أو موظفون بعد. أضف الموظفين وستتكون الخريطة تلقائيًا.
        </p>
      ) : null}

      <section className="grid gap-4 lg:grid-cols-2">
        {groups.map(([department, employees]) => (
          <article key={department} className="rounded-2xl border bg-card p-4">
            <div className="flex items-center justify-between gap-3 border-b pb-3">
              <h2 className="font-bold">{department}</h2>
              <span className="rounded-full bg-muted px-3 py-1 text-xs">{employees.length} موظف</span>
            </div>
            <div className="mt-3 space-y-2">
              {employees.map((employee: any) => (
                <div key={employee.id} className="rounded-xl border p-3">
                  <p className="font-medium">{employee.name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {employee.job_title || "دون مسمى وظيفي"} · {employee.employee_no || "دون رقم"}
                  </p>
                </div>
              ))}
            </div>
          </article>
        ))}
      </section>
    </main>
  );
}
