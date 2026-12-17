import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { canViewProjectFiles, projectFileTitles, type ProjectFileView } from "@shared/project-files";

const date = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", {
  timeZone: "Asia/Riyadh", year: "numeric", month: "short", day: "numeric",
});

function Failure({ code, retry }: { code?: string; retry: () => void }) {
  if (code === "UNAUTHORIZED") return <p role="alert">انتهت الجلسة. <a className="underline" href="/login">تسجيل الدخول</a></p>;
  if (code === "FORBIDDEN") return <p role="alert">لا تملك صلاحية عرض مستندات المشاريع.</p>;
  return <p role="alert">تعذّر تحميل الفهرس. <button type="button" className="underline" onClick={retry}>إعادة المحاولة</button></p>;
}

function Index({ view, scope }: { view: ProjectFileView; scope: string }) {
  const [term, setTerm] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const query = trpc.projects.projectFiles.useQuery({ scope, view, page, search }, {
    retry: false, gcTime: 0, refetchOnMount: "always",
  });
  const result = query.data;
  const pending = query.isFetching || query.isLoading;
  const retry = () => void query.refetch();
  const matched = result && result.tenantId === scope && result.view === view
    && result.page === page && result.search === search && Array.isArray(result.items);
  return <>
    <form className="flex flex-wrap gap-2" onSubmit={event => {
      event.preventDefault();
      if (pending) return;
      if (term.trim() === search && page === 1) retry();
      setSearch(term.trim());
      setPage(1);
    }}>
      <input type="search" aria-label="بحث في مستندات المشاريع"
        placeholder="اسم المشروع أو عنوان المستند أو رقمهما"
        className="min-w-0 grow rounded-lg border bg-background p-3"
        value={term} maxLength={120} onChange={event => setTerm(event.target.value)} />
      <button type="submit" disabled={pending} className="rounded-lg bg-primary px-5 py-3 text-primary-foreground">بحث</button>
      {(search || term) && <button type="button" className="underline" disabled={pending}
        onClick={() => { setTerm(""); setSearch(""); setPage(1); }}>مسح البحث</button>}
    </form>
    {pending ? <p role="status">جارٍ تحميل المستندات…</p>
      : !result || !matched || query.isError ? <Failure code={query.error?.data?.code} retry={retry} />
      : <>
        {!result.items.length ? <p role="status" className="rounded-lg border p-5">
          {search ? "لا توجد نتائج لهذا البحث." : page > 1 ? "لا توجد مستندات أخرى." :
            "لا توجد مستندات مفهرسة من هذا النوع مرتبطة بمشاريع المؤسسة."}
        </p> : <ul className="grid gap-3 sm:grid-cols-2">
          {result.items.map(item => <li key={item.id} className="break-words rounded-xl border bg-card p-4">
            <h2 className="font-bold">{item.title || "مستند دون عنوان"}</h2>
            <p>{item.projectName} · مشروع رقم <bdi>{item.projectId}</bdi></p>
            <p className="mt-1 text-sm">{item.type} · مستند رقم <bdi>{item.id}</bdi></p>
            <p className="text-sm">تاريخ الفهرسة {date.format(new Date(item.indexedAt))}</p>
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer">بيانات الفهرسة</summary>
              <p>{item.hasPointer ? "يوجد مرجع تخزين" : "لا يوجد مرجع تخزين"}</p>
              <p>{item.hasHash ? "توجد بصمة مسجلة" : "البصمة غير مسجلة"}</p>
            </details>
          </li>)}
        </ul>}
        <nav aria-label="صفحات الفهرس" className="flex items-center gap-4">
          <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="disabled:opacity-40">السابق</button>
          <span>الصفحة {page}</span>
          <button type="button" disabled={!result.hasMore || page >= 1000000}
            onClick={() => setPage(page + 1)} className="disabled:opacity-40">التالي</button>
          <button type="button" onClick={retry} className="mr-auto underline">تحديث</button>
        </nav>
      </>}
  </>;
}

export default function ProjectFiles({ view }: { view: ProjectFileView }) {
  const config = trpc.modules.current.useQuery(undefined, { retry: false, refetchOnMount: "always" });
  const current = config.data;
  const allowed = current?.tenant.id && !current.access.isPlatformOwner
    && canViewProjectFiles(current.enabledModules, current.access.permissions);
  return <main className="mx-auto max-w-5xl space-y-5 p-4 md:p-6" dir="rtl">
    <header>
      <h1 className="text-2xl font-bold">{projectFileTitles[view]}</h1>
      <p className="mt-1 text-sm text-muted-foreground">فهرس المستندات المرتبطة بمشاريع المؤسسة. لا يُثبت وجود مستند اعتماد محتواه.</p>
    </header>
    {config.isFetching || config.isLoading ? <p role="status">جارٍ التحقق من الصلاحيات…</p>
      : config.isError || !current ? <Failure code={config.error?.data?.code} retry={() => void config.refetch()} />
      : !allowed ? <p role="alert">يتطلب الفهرس صلاحيتَي المشاريع والمستندات.</p>
      : <Index key={current.tenant.id + "/" + view} scope={current.tenant.id} view={view} />}
  </main>;
}
