import { useState } from "react";
import { trpc } from "@/lib/trpc";

export default function DocSearch() {
  const [search, setSearch] = useState("");
  const query = trpc.documents.list.useQuery({ search, limit: 100 }, { retry: 1 });

  return (
    <main className="space-y-5 p-4 md:p-6" dir="rtl">
      <header>
        <h1 className="text-2xl font-bold">البحث في المستندات</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          البحث يتم في عنوان المستند ونوعه والجهة المرتبط بها داخل بيانات المؤسسة.
        </p>
      </header>

      <input
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="اكتب عنوانًا أو نوع مستند"
        className="min-h-11 w-full max-w-2xl rounded-xl border bg-background px-4"
      />

      {query.isLoading ? <p>جارٍ البحث…</p> : null}
      {query.isError ? <p className="text-red-700">تعذر تنفيذ البحث.</p> : null}

      {!query.isLoading && !query.isError && (query.data ?? []).length === 0 ? (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">
          لا توجد نتائج مطابقة.
        </p>
      ) : null}

      <section className="space-y-3">
        {(query.data ?? []).map((row: any) => (
          <article key={row.id} className="rounded-xl border bg-card p-4">
            <h2 className="font-bold">{row.title || "مستند دون عنوان"}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {row.doc_type} · {row.entity_type || "غير مرتبط بكيان"} · {row.has_verified_hash ? "بصمة موثقة" : "بلا بصمة موثقة"}
            </p>
          </article>
        ))}
      </section>
    </main>
  );
}
