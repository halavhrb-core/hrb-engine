import { useState } from "react";
import { trpc } from "@/lib/trpc";

const money = (value: unknown) =>
  new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value ?? 0));

export default function TrialBalance() {
  const [asOf, setAsOf] = useState(() => new Date().toISOString().slice(0, 10));
  const query = trpc.accountingBaseline.trialBalance.useQuery({ asOf }, { retry: 1 });
  const data = query.data;

  return (
    <main className="space-y-5 p-4 md:p-6" dir="rtl">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">ميزان المراجعة</h1>
          <p className="mt-1 text-sm text-muted-foreground">محسوب من القيود المرحلة فعليًا في حسابات المؤسسة.</p>
        </div>
        <label className="text-sm font-medium">
          حتى تاريخ
          <input type="date" value={asOf} onChange={(event) => setAsOf(event.target.value)}
            className="mr-2 min-h-10 rounded-lg border bg-background px-3" />
        </label>
      </header>

      {query.isLoading ? <p>جارٍ احتساب الميزان…</p> : null}
      {query.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
          تعذر احتساب ميزان المراجعة.
          <button className="mr-3 underline" onClick={() => query.refetch()}>إعادة المحاولة</button>
        </div>
      ) : null}

      {data ? (
        <>
          <section className="grid gap-3 sm:grid-cols-3">
            <article className="rounded-xl border bg-card p-4">
              <p className="text-sm text-muted-foreground">إجمالي المدين</p>
              <p className="mt-2 text-xl font-bold">{money(data.totals.debit)} ر.س</p>
            </article>
            <article className="rounded-xl border bg-card p-4">
              <p className="text-sm text-muted-foreground">إجمالي الدائن</p>
              <p className="mt-2 text-xl font-bold">{money(data.totals.credit)} ر.س</p>
            </article>
            <article className="rounded-xl border bg-card p-4">
              <p className="text-sm text-muted-foreground">حالة التوازن</p>
              <p className="mt-2 text-xl font-bold">{data.balanced ? "متوازن" : "يحتاج مراجعة"}</p>
            </article>
          </section>

          <section className="overflow-x-auto rounded-xl border bg-card">
            {data.accounts.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">لا توجد حسابات أو قيود مرحلة حتى التاريخ المحدد.</p>
            ) : (
              <table className="w-full min-w-[760px] text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="p-3 text-right">الرمز</th>
                    <th className="p-3 text-right">الحساب</th>
                    <th className="p-3 text-right">الحركة المدينة</th>
                    <th className="p-3 text-right">الحركة الدائنة</th>
                    <th className="p-3 text-right">الرصيد المدين</th>
                    <th className="p-3 text-right">الرصيد الدائن</th>
                  </tr>
                </thead>
                <tbody>
                  {data.accounts.map((row) => (
                    <tr key={row.id} className="border-t">
                      <td className="p-3 font-mono">{row.code}</td>
                      <td className="p-3 font-medium">{row.name}</td>
                      <td className="p-3">{money(row.debit)}</td>
                      <td className="p-3">{money(row.credit)}</td>
                      <td className="p-3">{money(row.debitBalance)}</td>
                      <td className="p-3">{money(row.creditBalance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </>
      ) : null}
    </main>
  );
}
