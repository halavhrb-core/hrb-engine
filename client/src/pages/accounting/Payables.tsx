import { trpc } from "@/lib/trpc";
import {
  parseVerifiedCurrency,
  parseVerifiedPayableAmount,
} from "@shared/accounting-payables";

const money = new Intl.NumberFormat("ar-SA", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export default function Payables() {
  const query = trpc.retailPurchaseWorkflow.listPaymentRequests.useQuery(undefined, { retry: 1 });
  const rows = query.data ?? [];

  return (
    <main className="space-y-5 p-4 md:p-6" dir="rtl">
      <header>
        <h1 className="text-2xl font-bold">طلبات دفع الموردين</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          يعرض طلبات الدفع المرتبطة بالمشتريات المطابقة فقط؛ ولا يمثل كشفًا شاملًا لأرصدة الدائنين والالتزامات المستحقة.
        </p>
      </header>

      {query.isLoading ? <p>جارٍ تحميل طلبات الدفع…</p> : null}
      {query.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
          تعذر تحميل طلبات الدفع.
          <button className="mr-3 underline" onClick={() => query.refetch()}>إعادة المحاولة</button>
        </div>
      ) : null}

      {!query.isLoading && !query.isError && rows.length === 0 ? (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">
          لا توجد طلبات دفع موردين حتى الآن.
        </p>
      ) : null}

      <section className="overflow-x-auto rounded-xl border bg-card">
        {rows.length > 0 ? (
          <table className="w-full min-w-[820px] text-sm">
            <thead className="bg-muted/50">
              <tr>
                <th className="p-3 text-right">المورد</th>
                <th className="p-3 text-right">فاتورة المورد</th>
                <th className="p-3 text-right">طلب الشراء</th>
                <th className="p-3 text-right">الاستلام</th>
                <th className="p-3 text-right">المبلغ</th>
                <th className="p-3 text-right">الحالة</th>
                <th className="p-3 text-right">التاريخ</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(row => {
                const amount = parseVerifiedPayableAmount(row.amount);
                const currency = parseVerifiedCurrency(row.currency);
                return (
                  <tr key={row.payment_request_id} className="border-t">
                    <td className="p-3 font-medium">{row.supplier_name ?? "مورد غير محدد"}</td>
                    <td className="p-3">{row.supplier_invoice_ref}</td>
                    <td className="p-3">{row.request_number}</td>
                    <td className="p-3">{row.receipt_number}</td>
                    <td className="p-3 font-bold">
                      {amount === null || currency === null ? "—" : `${money.format(amount)} ${currency}`}
                    </td>
                    <td className="p-3">{row.status}</td>
                    <td className="p-3">{row.created_at ? new Date(row.created_at).toLocaleDateString("ar-SA") : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : null}
      </section>
    </main>
  );
}
