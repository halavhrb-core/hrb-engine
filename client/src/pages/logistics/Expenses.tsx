import { useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";

const today = () => new Date().toISOString().slice(0, 10);

export default function Expenses() {
  const utils = trpc.useUtils();
  const expenses = trpc.accounting.getExpenses.useQuery({ type: "operational" }, { retry: 1 });
  const categories = trpc.accounting.getExpenseCategories.useQuery(undefined, { retry: 1 });
  const operationalCategories = useMemo(
    () => (categories.data ?? []).filter((row: any) => row.type === "operational"),
    [categories.data],
  );

  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [date, setDate] = useState(today());
  const [vendor, setVendor] = useState("");
  const [reference, setReference] = useState("");

  const create = trpc.accounting.createExpense.useMutation({
    async onSuccess() {
      await Promise.all([
        utils.accounting.getExpenses.invalidate(),
        utils.accounting.getFinancialSummary.invalidate(),
      ]);
      setAmount("");
      setDescription("");
      setVendor("");
      setReference("");
    },
  });

  const selectedCategory = operationalCategories.find((row: any) => String(row.id) === categoryId);

  const submit = () => {
    if (!selectedCategory || !description.trim() || Number(amount) <= 0) return;
    create.mutate({
      categoryId: Number(selectedCategory.id),
      categoryName: String(selectedCategory.name),
      type: "operational",
      amount: Number(amount),
      description: description.trim(),
      date,
      vendor: vendor.trim() || undefined,
      reference: reference.trim() || undefined,
    });
  };

  return (
    <main className="space-y-5 p-4 md:p-6" dir="rtl">
      <header>
        <h1 className="text-2xl font-bold">المصروفات التشغيلية</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          تسجل المصروفات في حسابات المؤسسة وتظهر من قاعدة البيانات الفعلية.
        </p>
      </header>

      <section className="grid gap-3 rounded-xl border bg-card p-4 md:grid-cols-2">
        <label className="text-sm font-medium">
          بند المصروف
          <select
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
            className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3"
          >
            <option value="">اختر البند</option>
            {operationalCategories.map((row: any) => (
              <option key={row.id} value={row.id}>{row.name}</option>
            ))}
          </select>
        </label>

        <label className="text-sm font-medium">
          المبلغ
          <input
            type="number"
            min="0.01"
            step="0.01"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3"
          />
        </label>

        <label className="text-sm font-medium md:col-span-2">
          البيان
          <input
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={2000}
            className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3"
          />
        </label>

        <label className="text-sm font-medium">
          التاريخ
          <input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3"
          />
        </label>

        <label className="text-sm font-medium">
          المورد أو الجهة
          <input
            value={vendor}
            onChange={(event) => setVendor(event.target.value)}
            maxLength={150}
            className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3"
          />
        </label>

        <label className="text-sm font-medium md:col-span-2">
          المرجع
          <input
            value={reference}
            onChange={(event) => setReference(event.target.value)}
            maxLength={100}
            className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3"
          />
        </label>

        <button
          type="button"
          onClick={submit}
          disabled={create.isPending || !selectedCategory || !description.trim() || Number(amount) <= 0}
          className="min-h-11 rounded-lg bg-primary px-4 font-bold text-primary-foreground disabled:opacity-50 md:col-span-2"
        >
          {create.isPending ? "جارٍ الحفظ…" : "حفظ المصروف"}
        </button>

        {operationalCategories.length === 0 && !categories.isLoading ? (
          <p className="text-sm text-amber-700 md:col-span-2">
            لا يوجد بند مصروف تشغيلي مهيأ بعد. أضف بندًا محاسبيًا تشغيليًا أولًا.
          </p>
        ) : null}
        {create.isError ? <p className="text-sm text-red-700 md:col-span-2">تعذر حفظ المصروف.</p> : null}
      </section>

      {expenses.isLoading ? <p>جارٍ تحميل المصروفات…</p> : null}
      {expenses.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
          تعذر تحميل المصروفات.
          <button className="mr-3 underline" onClick={() => expenses.refetch()}>إعادة المحاولة</button>
        </div>
      ) : null}

      {!expenses.isLoading && !expenses.isError && (expenses.data ?? []).length === 0 ? (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">
          لا توجد مصروفات تشغيلية مسجلة حتى الآن.
        </p>
      ) : null}

      <section className="space-y-3">
        {(expenses.data ?? []).map((row: any) => (
          <article key={row.id} className="rounded-xl border bg-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-bold">{row.category_name || "مصروف تشغيلي"}</h2>
                <p className="mt-1 text-sm">{row.description}</p>
                <p className="mt-2 text-xs text-muted-foreground">
                  {row.date} · {row.vendor || "دون جهة"} · {row.reference || "دون مرجع"}
                </p>
              </div>
              <div className="text-left">
                <p className="text-lg font-bold">{Number(row.amount ?? 0).toLocaleString("ar-SA")} ر.س</p>
                <p className="mt-1 text-xs text-muted-foreground">{row.status || "مسجل"}</p>
              </div>
            </div>
          </article>
        ))}
      </section>
    </main>
  );
}
