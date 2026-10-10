import { useState } from "react";
import { trpc } from "@/lib/trpc";

export default function CostCenters() {
  const utils = trpc.useUtils();
  const list = trpc.accounting.listCostCenters.useQuery(undefined, { retry: 1 });
  const [code, setCode] = useState("");
  const [name, setName] = useState("");

  const create = trpc.accounting.createCostCenter.useMutation({
    async onSuccess() {
      setCode("");
      setName("");
      await utils.accounting.listCostCenters.invalidate();
    },
  });

  return (
    <main className="space-y-5 p-4 md:p-6" dir="rtl">
      <header>
        <h1 className="text-2xl font-bold">مراكز التكلفة</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          أنشئ مراكز تكلفة حقيقية لتجميع مصروفات وإيرادات الأقسام أو المواقع أو المشاريع.
        </p>
      </header>

      <section className="grid gap-3 rounded-xl border bg-card p-4 md:grid-cols-[180px_1fr_150px] md:items-end">
        <label className="text-sm font-medium">
          الرمز
          <input
            value={code}
            onChange={(event) => setCode(event.target.value)}
            maxLength={32}
            className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3"
          />
        </label>
        <label className="text-sm font-medium">
          الاسم
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={128}
            className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3"
          />
        </label>
        <button
          type="button"
          onClick={() => create.mutate({ code: code.trim(), name: name.trim() })}
          disabled={create.isPending || !code.trim() || name.trim().length < 2}
          className="min-h-11 rounded-lg bg-primary px-4 font-bold text-primary-foreground disabled:opacity-50"
        >
          حفظ المركز
        </button>
        {create.isError ? <p className="text-sm text-red-700 md:col-span-3">{create.error.message}</p> : null}
      </section>

      {list.isLoading ? <p>جارٍ تحميل مراكز التكلفة…</p> : null}
      {list.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
          تعذر تحميل مراكز التكلفة.
          <button className="mr-3 underline" onClick={() => list.refetch()}>إعادة المحاولة</button>
        </div>
      ) : null}

      {!list.isLoading && !list.isError && (list.data ?? []).length === 0 ? (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">
          لا توجد مراكز تكلفة حتى الآن.
        </p>
      ) : null}

      <section className="grid gap-3 md:grid-cols-2">
        {(list.data ?? []).map((row: any) => (
          <article key={row.id} className="rounded-xl border bg-card p-4">
            <p className="text-xs text-muted-foreground">{row.code}</p>
            <h2 className="mt-1 font-bold">{row.name}</h2>
          </article>
        ))}
      </section>
    </main>
  );
}
