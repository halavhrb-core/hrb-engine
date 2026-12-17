import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { canReadDocumentIndex, type DocumentView } from "@shared/customer-document-index";

const titles = {
  archive: "أرشيف المستندات",
  quotation: "عروض أسعار العملاء",
  contract: "عقود العملاء",
  complaint: "شكاوى العملاء",
};
const date = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", {
  timeZone: "Asia/Riyadh", year: "numeric", month: "short", day: "numeric",
});

function Failure({ code, retry }: { code?: string; retry: () => void }) {
  if (code === "UNAUTHORIZED") return <p role="alert">انتهت الجلسة. <a className="underline" href="/login">تسجيل الدخول</a></p>;
  if (code === "FORBIDDEN") return <p role="alert">لا تملك صلاحية عرض هذا السجل.</p>;
  return <p role="alert">تعذّر تحميل السجل. <button type="button" className="underline" onClick={retry}>إعادة المحاولة</button></p>;
}

function Records({ scope, view }: { scope: string; view: DocumentView }) {
  const [term, setTerm] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const query = trpc.documents.indexPage.useQuery({ scope, view, search, page }, {
    retry: false, gcTime: 0, refetchOnMount: "always",
  });
  const result = query.data;
  const pending = query.isLoading || query.isFetching;
  const retry = () => void query.refetch();
  const valid = result && result.tenantId === scope && result.view === view
    && result.search === search && result.page === page && Array.isArray(result.items);
  const archive = view === "archive";
  return <>
    <form className="flex flex-wrap gap-2" onSubmit={event => {
      event.preventDefault();
      if (pending) return;
      const value = term.trim();
      if (value === search && page === 1) retry();
      setSearch(value);
      setPage(1);
    }}>
      <input type="search" aria-label="بحث في السجل" maxLength={160} value={term}
        className="min-w-0 grow rounded-lg border bg-background p-3"
        placeholder={archive ? "العنوان أو النوع أو رقم المستند" : "اسم العميل أو عنوان المستند أو رقمه"}
        onChange={event => setTerm(event.target.value)} />
      <button type="submit" disabled={pending} className="rounded-lg bg-primary px-5 py-3 text-primary-foreground">بحث</button>
      {(search || term) && <button type="button" disabled={pending} className="underline"
        onClick={() => { setTerm(""); setSearch(""); setPage(1); }}>مسح البحث</button>}
    </form>
    {pending ? <p role="status">جارٍ تحميل السجل…</p>
      : query.isError || !valid || !result ? <Failure code={query.error?.data?.code} retry={retry} />
      : <>
        {!result.items.length ? <p role="status" className="rounded-xl border p-5">
          {search ? "لا توجد نتائج لهذا البحث." : page > 1 ? "لا توجد سجلات أخرى." :
            archive ? "لم تُفهرس مستندات لهذه المؤسسة بعد." : "لا توجد مستندات من هذا النوع مرتبطة بعملاء المؤسسة."}
        </p> : <ul className="grid gap-3 md:grid-cols-2">
          {result.items.map(item => <li key={item.id} className="rounded-xl border bg-card p-4 break-words">
            <h2 className="font-bold">{item.title || "مستند دون عنوان"}</h2>
            {item.customerName && <p>{item.customerName}</p>}
            <p className="mt-1 text-sm">{item.docType} · رقم <bdi>{item.id}</bdi> · {date.format(new Date(item.createdAt))}</p>
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer">بيانات الفهرسة</summary>
              <p>{item.hasPointer ? "يوجد مرجع تخزين" : "لا يوجد مرجع تخزين"}</p>
              <p>{item.hasHash ? "توجد بصمة مسجّلة" : "البصمة غير مسجّلة"}</p>
              {item.mimeType && <p><bdi>{item.mimeType}</bdi></p>}
              {item.sizeBytes !== null && <p><bdi>{item.sizeBytes}</bdi> بايت</p>}
            </details>
          </li>)}
        </ul>}
        <nav aria-label="صفحات السجل" className="flex items-center gap-4">
          <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="disabled:opacity-40">السابق</button>
          <span>الصفحة {page}</span>
          <button type="button" disabled={!result.hasMore || page >= 1000000}
            onClick={() => setPage(page + 1)} className="disabled:opacity-40">التالي</button>
          <button type="button" onClick={retry} className="mr-auto underline">تحديث</button>
        </nav>
      </>}
  </>;
}

export default function DocumentIndex({ view }: { view: DocumentView }) {
  const config = trpc.modules.current.useQuery(undefined, { retry: false, refetchOnMount: "always" });
  const current = config.data;
  const allowed = current && current.tenant.id && !current.access.isPlatformOwner &&
    canReadDocumentIndex(view, current.enabledModules, current.access.permissions);
  return <main dir="rtl" className="mx-auto max-w-5xl space-y-5 p-4 md:p-6">
    <header>
      <h1 className="text-2xl font-bold">{titles[view]}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{view === "archive"
        ? "فهرس مستندات المؤسسة، مرتّب من الأحدث."
        : "المستندات المفهرسة لهذا النوع والمرتبطة بسجل عميل داخل المؤسسة."}</p>
    </header>
    {config.isLoading || config.isFetching ? <p role="status">جارٍ التحقق من الصلاحيات…</p>
      : config.isError || !current ? <Failure code={config.error?.data?.code} retry={() => void config.refetch()} />
      : !allowed ? <p role="alert">{view === "archive" ? "يتطلب الأرشيف صلاحية المستندات." :
        "يتطلب هذا السجل صلاحيتَي المستندات وإدارة علاقات العملاء."}</p>
      : <Records key={current.tenant.id + "/" + view} scope={current.tenant.id} view={view} />}
  </main>;
}
