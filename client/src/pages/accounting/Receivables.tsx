import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { parseVerifiedReceivableAmount } from "../../../../shared/accounting-receivables";

const moneyFormatter = new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = (value: unknown) => {
  const amount = parseVerifiedReceivableAmount(value);
  return amount === null ? "—" : moneyFormatter.format(amount);
};

const labels: Record<string, string> = {
  current: "غير متأخر",
  "1_30": "من يوم إلى 30 يومًا",
  "31_60": "من 31 إلى 60 يومًا",
  "61_90": "من 61 إلى 90 يومًا",
  "91_plus": "أكثر من 90 يومًا",
  unknown: "غير مصنف — تاريخ الاستحقاق مفقود",
};

export default function Receivables() {
  const [asOf, setAsOf] = useState(() => new Date().toISOString().slice(0, 10));
  const query = trpc.accountingBaseline.receivablesAging.useQuery({ asOf }, { retry: 1 });
  const data = query.data;

  return (
    <main className="space-y-5 p-4 md:p-6" dir="rtl">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">العملاء والمدينون</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            المبالغ المتبقية محسوبة من فواتير المؤسسة والمدفوعات المسجلة فعليًا؛ غياب تاريخ الاستحقاق لا يُحوّل الفاتورة إلى متأخرة.
          </p>
        </div>
        <label className="text-sm font-medium">
          حتى تاريخ
          <input type="date" value={asOf} onChange={(event) => setAsOf(event.target.value)}
            className="mr-2 min-h-10 rounded-lg border bg-background px-3" />
        </label>
      </header>

      {query.isLoading ? <p>جارٍ احتساب المديونيات…</p> : null}
      {query.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
          تعذر قراءة المديونيات.
          <button className="mr-3 underline" onClick={() => query.refetch()}>إعادة المحاولة</button>
        </div>
      ) : null}

      {data ? (
        <>
          <section className="rounded-xl border bg-card p-4">
            <p className="text-sm text-muted-foreground">إجمالي المبالغ المستحقة</p>
            <p className="mt-2 text-2xl font-bold">{money(data.totalOutstanding)} ر.س</p>
            {!data.amountsComplete ? <p className="mt-2 text-xs text-amber-700">الإجمالي غير مكتمل لوجود مبلغ غير متحقق.</p> : null}
          </section>

          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {Object.entries(data.buckets).map(([key, value]) => (
              <article key={key} className="rounded-xl border bg-card p-4">
                <p className="text-xs text-muted-foreground">{labels[key] ?? key}</p>
                <p className="mt-2 font-bold">{money(value)} ر.س</p>
              </article>
            ))}
          </section>

          <section className="overflow-x-auto rounded-xl border bg-card">
            {data.invoices.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">لا توجد مبالغ مستحقة على العملاء حتى التاريخ المحدد.</p>
            ) : (
              <table className="w-full min-w-[900px] text-sm">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="p-3 text-right">الفاتورة</th>
                    <th className="p-3 text-right">العميل</th>
                    <th className="p-3 text-right">الإجمالي</th>
                    <th className="p-3 text-right">المدفوع</th>
                    <th className="p-3 text-right">المتبقي</th>
                    <th className="p-3 text-right">الاستحقاق</th>
                    <th className="p-3 text-right">التأخير</th>
                  </tr>
                </thead>
                <tbody>
                  {data.invoices.map((row) => (
                    <tr key={row.invoiceId} className="border-t">
                      <td className="p-3 font-medium">{row.invoiceNumber}</td>
                      <td className="p-3">{row.customerName ?? "غير محدد"}</td>
                      <td className="p-3">{money(row.grossAmount)}</td>
                      <td className="p-3">{money(row.paidAmount)}</td>
                      <td className="p-3 font-bold">{money(row.outstandingAmount)}</td>
                      <td className="p-3">{row.dueDate ?? "غير محدد"}</td>
                      <td className="p-3">{row.daysPastDue === null ? "غير مصنف" : row.daysPastDue > 0 ? String(row.daysPastDue) + " يوم" : "غير متأخر"}</td>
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
