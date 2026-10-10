import { useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";

export default function OrgChart() {
  const [page, setPage] = useState(0);
  const query = trpc.hr.listEmployees.useQuery({limit:100, offset:page*100}, { retry: 1 });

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
          عرض الموظفين حسب الأقسام، بحد 100 موظف في الصفحة. الأعداد أدناه تخص الصفحة الحالية.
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
          لا توجد سجلات في هذه الصفحة.
        </p>
      ) : null}

      <nav className="flex gap-4" aria-label="صفحات السجلات"><button disabled={page===0 || query.isFetching} onClick={() => setPage(page-1)}>السابق</button><span>الصفحة {page+1}</span><button disabled={query.isFetching || (query.data?.length ?? 0)<100} onClick={() => setPage(page+1)}>التالي</button></nav>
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
