import { useState } from "react";
import { trpc } from "@/lib/trpc";

const pageSize = 25;
const empty = { search: "", docType: "", entityId: "", linkedTo: "" };
const field = "mt-1 min-h-11 w-full rounded-lg border bg-background px-3 text-sm";
const button = "min-h-11 rounded-lg border px-4 text-sm disabled:opacity-40";

export default function Archive() {
  const [filters, setFilters] = useState(empty);
  const [draft, setDraft] = useState(empty);
  const [offset, setOffset] = useState(0);
  const list = trpc.documents.list.useQuery({
    search: filters.search.trim(),
    docType: filters.docType.trim() || undefined,
    linkedTo: filters.linkedTo === "customer" || filters.linkedTo === "transaction" ? filters.linkedTo : undefined,
    entityId: filters.entityId.trim() || undefined,
    limit: pageSize + 1,
    offset,
  }, { retry: 1 });
  const rows = list.data ?? [];
  const apply = (next: typeof empty) => {
    setOffset(0);
    setFilters(next);
    setDraft(next);
  };

  return (
    <main dir="rtl" className="space-y-5 p-4 md:p-6">
      <header>
        <h1 className="text-2xl font-bold">أرشيف المستندات</h1>
        <p className="mt-1 text-sm text-muted-foreground">تظهر الروابط المباشرة المسجّلة في مؤسستك. وجود البصمة لا يؤكد سلامة الملف أو فحصه.</p>
      </header>
      <form className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4"
        onSubmit={event => { event.preventDefault(); apply(draft); }}>
        <label>بحث
          <input type="search" maxLength={160} placeholder="العنوان أو الرقم أو النوع" className={field}
            value={draft.search} onChange={e => setDraft({ ...draft, search: e.target.value })} />
        </label>
        <label>مرتبط بـ
          <select className={field} value={draft.linkedTo} onChange={e => setDraft({ ...draft, linkedTo: e.target.value })}>
            <option value="">الكل</option><option value="customer">عميل</option><option value="transaction">معاملة مالية</option>
          </select>
        </label>
        <label>معرّف العميل أو المعاملة
          <input maxLength={128} className={field} value={draft.entityId}
            onChange={e => setDraft({ ...draft, entityId: e.target.value })} />
        </label>
        <label>نوع المستند كما سُجّل
          <input maxLength={48} className={field} value={draft.docType}
            onChange={e => setDraft({ ...draft, docType: e.target.value })} />
        </label>
        <div className="col-span-full flex gap-2">
          <button className={button + " bg-primary text-primary-foreground"} type="submit">عرض النتائج</button>
          <button className={button} type="button" onClick={() => apply(empty)}>مسح الفلاتر</button>
        </div>
      </form>
      <section aria-live="polite" className="space-y-3">
        {list.isLoading ? <p>جارٍ تحميل الأرشيف…</p> : list.isError ? (
          <p role="alert">تعذّر تحميل الأرشيف. <button className="underline" onClick={() => list.refetch()}>إعادة المحاولة</button></p>
        ) : rows.length === 0 ? <p>لا توجد مستندات مطابقة في هذه الصفحة.</p> :
          rows.slice(0, pageSize).map(row => (
            <article key={String(row.id)} className="grid gap-2 rounded-xl border bg-card p-4 text-sm md:grid-cols-3">
              <div className="min-w-0 break-words">
                <h2 className="font-semibold">{String(row.title || "مستند دون عنوان")}</h2>
                <p>رقم المستند <bdi>{String(row.id)}</bdi></p>
                <span>{String(row.doc_type || "نوع غير محدد")}</span>
              </div>
              <div className="min-w-0 break-words">
                <p>الارتباط · <bdi>{String(row.entity_type || "غير محدد")} {String(row.entity_id ?? "")}</bdi></p>
                <p>{row.created_at ? new Date(String(row.created_at)).toLocaleDateString("ar-SA-u-ca-gregory", {timeZone: "Asia/Riyadh"}) : "التاريخ غير متاح"}</p>
              </div>
              <div>
                <p>{row.has_storage ? "مرجع حفظ مسجّل" : "دون مرجع حفظ"}</p>
                <p>{row.has_verified_hash ? "بصمة مسجّلة" : "دون بصمة"}</p>
              </div>
            </article>
          ))}
      </section>
      <nav aria-label="صفحات الأرشيف" className="flex items-center justify-between">
        <button className={button} disabled={!offset || list.isLoading} onClick={() => setOffset(offset - pageSize)}>السابق</button>
        <span>صفحة {offset / pageSize + 1}</span>
        <button className={button} disabled={list.isLoading || list.isError || rows.length <= pageSize || offset >= 1000000}
          onClick={() => setOffset(offset + pageSize)}>التالي</button>
      </nav>
    </main>
  );
}
