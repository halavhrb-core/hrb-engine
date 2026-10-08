import { useState } from "react";
import { trpc } from "@/lib/trpc";

const money = (value: unknown) =>
  new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value ?? 0));

export default function DeadStock() {
  const [inactiveDays, setInactiveDays] = useState(90);
  const query = trpc.inventory.listDeadStock.useQuery({ inactiveDays, limit: 200 }, { retry: 1 });
  const rows = query.data ?? [];
  const totalValue = rows.reduce((sum: number, row: any) => sum + Number(row.inventory_value ?? 0), 0);

  return (
    <main className="space-y-5 p-4 md:p-6" dir="rtl">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">المخزون الراكد</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            أصناف لها كمية فعلية ولم تسجل عليها حركة خلال المدة المحددة.
          </p>
        </div>
        <label className="text-sm font-medium">
          مدة عدم الحركة
          <select
            value={inactiveDays}
            onChange={(event) => setInactiveDays(Number(event.target.value))}
            className="mr-2 min-h-10 rounded-lg border bg-background px-3"
          >
            <option value={30}>30 يومًا</option>
            <option value={60}>60 يومًا</option>
            <option value={90}>90 يومًا</option>
            <option value={180}>180 يومًا</option>
            <option value={365}>سنة</option>
          </select>
        </label>
      </header>

      {query.isLoading ? <p>جارٍ تحليل حركة المخزون…</p> : null}
      {query.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
          تعذر حساب المخزون الراكد.
          <button className="mr-3 underline" onClick={() => query.refetch()}>إعادة المحاولة</button>
        </div>
      ) : null}

      {!query.isLoading && !query.isError ? (
        <>
          <section className="grid gap-3 sm:grid-cols-2">
            <article className="rounded-xl border bg-card p-4">
              <p className="text-sm text-muted-foreground">عدد الأصناف الراكدة</p>
              <p className="mt-2 text-2xl font-bold">{rows.length}</p>
            </article>
            <article className="rounded-xl border bg-card p-4">
              <p className="text-sm text-muted-foreground">قيمة المخزون الراكد بالتكلفة</p>
              <p className="mt-2 text-2xl font-bold">{money(totalValue)} ر.س</p>
            </article>
          </section>

          {rows.length === 0 ? (
            <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">
              لا توجد أصناف تنطبق عليها مدة الركود المحددة.
            </p>
          ) : (
            <section className="overflow-x-auto rounded-xl border bg-card">
              <table className="w-full min-w-[820px] text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="p-3 text-right">الصنف</th>
                    <th className="p-3 text-right">المستودع</th>
                    <th className="p-3 text-right">الكمية</th>
                    <th className="p-3 text-right">آخر حركة</th>
                    <th className="p-3 text-right">أيام الركود</th>
                    <th className="p-3 text-right">القيمة</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row: any) => (
                    <tr key={row.id} className="border-t">
                      <td className="p-3">
                        <p className="font-medium">{row.name}</p>
                        <p className="text-xs text-muted-foreground">{row.sku ?? "دون رمز"}</p>
                      </td>
                      <td className="p-3">{row.warehouse_name ?? "دون مستودع"}</td>
                      <td className="p-3">{Number(row.quantity ?? 0)}</td>
                      <td className="p-3">{row.last_movement_at ? new Date(row.last_movement_at).toLocaleDateString("ar-SA") : "—"}</td>
                      <td className="p-3 font-bold">{row.inactive_days}</td>
                      <td className="p-3">{money(row.inventory_value)} ر.س</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
        </>
      ) : null}
    </main>
  );
}
