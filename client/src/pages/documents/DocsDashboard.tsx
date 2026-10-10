import { trpc } from "@/lib/trpc";

const sizeLabel = (value: unknown) => {
  const bytes = Number(value ?? 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return "غير محدد";
  if (bytes < 1024) return String(bytes) + " بايت";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " كيلوبايت";
  return (bytes / (1024 * 1024)).toFixed(1) + " ميجابايت";
};

export default function DocsDashboard() {
  const query = trpc.documents.list.useQuery({ search: "", limit: 100 }, { retry: 1 });
  const rows = query.data ?? [];

  return (
    <main className="space-y-5 p-4 md:p-6" dir="rtl">
      <header>
        <h1 className="text-2xl font-bold">مركز المستندات</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          يعرض المستندات المسجلة فعليًا داخل المؤسسة وحالة وجود الملف والبصمة.
        </p>
      </header>

      {query.isLoading ? <p>جارٍ تحميل المستندات…</p> : null}
      {query.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
          تعذر تحميل المستندات.
          <button className="mr-3 underline" onClick={() => query.refetch()}>إعادة المحاولة</button>
        </div>
      ) : null}

      {!query.isLoading && !query.isError && rows.length === 0 ? (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">
          لم تُسجل مستندات لهذه المؤسسة حتى الآن.
        </p>
      ) : null}

      <section className="grid gap-3 md:grid-cols-2">
        {rows.map((row: any) => (
          <article key={row.id} className="rounded-xl border bg-card p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-bold">{row.title || "مستند دون عنوان"}</h2>
                <p className="mt-1 text-xs text-muted-foreground">{row.doc_type}</p>
              </div>
              <span className="rounded-full border px-2 py-1 text-xs">
                {row.has_storage ? "ملف محفوظ" : "بيانات فقط"}
              </span>
            </div>
            <div className="mt-3 grid gap-1 text-xs text-muted-foreground">
              <span>النوع: {row.mime_type || "غير محدد"}</span>
              <span>الحجم: {sizeLabel(row.size_bytes)}</span>
              <span>البصمة: {row.has_verified_hash ? "موثقة" : "غير موثقة"}</span>
              <span>التاريخ: {row.created_at ? new Date(row.created_at).toLocaleDateString("ar-SA") : "—"}</span>
            </div>
          </article>
        ))}
      </section>
    </main>
  );
}
