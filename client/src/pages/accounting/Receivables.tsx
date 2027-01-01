import { useState } from "react";
import { downloadRows, printRows } from "@/finance/reportTools.mjs";
import { trpc } from "@/lib/trpc";

const money = (value: unknown) =>
  new Intl.NumberFormat("ar-SA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value ?? 0));

const labels: Record<string, string> = {
  current: "غير متأخر",
  "1_30": "من يوم إلى 30 يومًا",
  "31_60": "من 31 إلى 60 يومًا",
  "61_90": "من 61 إلى 90 يومًا",
  "91_plus": "أكثر من 90 يومًا",
};

function CustomerStatement({ id, name, end }: { id: number; name: string; end: string }) {
  const [start,setStart] = useState(end.slice(0,8)+"01");
  const valid = Boolean(start && end && start <= end);
  const ledger = trpc.accountingBaseline.customerSubledger.useQuery(
    {customerId:id, dateFrom:start, dateTo:end}, {enabled:valid,retry:false},
  );
  const entries = ledger.data ?? [];
  const rows = [
    ["التاريخ","نوع الحركة","المرجع","مدين","دائن","الرصيد بالريال"],
    ...entries.map(r=>[String(r.date),r.kind==="opening"?"رصيد افتتاحي":r.kind==="invoice"?"فاتورة":"تحصيل",
      String(r.reference??"—"),String(r.debit),String(r.credit),String(r.balance)]),
  ];
  const title = "كشف حساب " + name + " من " + start + " إلى " + end;
  return <article className="space-y-3 rounded-xl border bg-card p-4">
    <div className="flex flex-wrap items-center gap-4">
      <h2 className="font-bold">كشف حساب {name}</h2>
      <label>من <input type="date" className="rounded-lg border p-2" max={end} value={start} onChange={e=>setStart(e.target.value)}/></label>
      <span>حتى <bdi>{end}</bdi></span>
    </div>
    {!valid ? <p role="alert">اختر بداية لا تتجاوز تاريخ النهاية.</p> :
      ledger.isError ? <p role="alert">تعذرت قراءة كشف العميل.</p> :
      ledger.isFetching || !ledger.data ? <p>جارٍ تجهيز الكشف…</p> :
      <><div className="flex flex-wrap gap-4">
        <button className="rounded-lg border p-2" onClick={()=>downloadRows("Madar-"+id+"-"+start+"-"+end,rows)}>تنزيل كشف Excel</button>
        <button className="rounded-lg border p-2" onClick={()=>printRows(title,rows)}>طباعة الكشف أو حفظ PDF</button>
        <strong>الرصيد الختامي {money(entries.at(-1)?.balance)} ر.س</strong>
      </div>
      <div className="max-h-96 overflow-auto"><table className="w-full text-sm">
        <thead className="sticky top-0 bg-card"><tr>{rows[0].map(h=><th key={h} className="p-2 text-right">{h}</th>)}</tr></thead>
        <tbody>{rows.slice(1).map((row,i)=><tr key={i} className="border-t">{row.map((value,j)=><td key={j} className="p-2"><bdi>{value}</bdi></td>)}</tr>)}</tbody>
      </table></div></>}
  </article>;
}

export default function Receivables() {
  const [selected,select] = useState<{id:number; name:string}|null>(null);
  const [asOf, setAsOf] = useState(() => new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Riyadh"}).format(new Date()));
  const query = trpc.accountingBaseline.receivablesAging.useQuery({ asOf }, { retry: 1 });
  const data = query.data;

  return (
    <main className="space-y-5 p-4 md:p-6" dir="rtl">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">العملاء والمدينون</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            المبالغ المتبقية محسوبة من فواتير المؤسسة والمدفوعات المسجلة فعليًا.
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

      {selected && <CustomerStatement key={selected.id} {...selected} end={asOf} />}
      {data ? (
        <>
          <section className="rounded-xl border bg-card p-4">
            <p className="text-sm text-muted-foreground">إجمالي المبالغ المستحقة</p>
            <p className="mt-2 text-2xl font-bold">{money(data.totalOutstanding)} ر.س</p>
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
                      <td className="p-3">{row.customerId ? <button className="text-primary underline" onClick={()=>select({id:Number(row.customerId),name:row.customerName??String(row.customerId)})}>{row.customerName??row.customerId} · كشف الحساب</button>:"غير محدد"}</td>
                      <td className="p-3">{money(row.grossAmount)}</td>
                      <td className="p-3">{money(row.paidAmount)}</td>
                      <td className="p-3 font-bold">{money(row.outstandingAmount)}</td>
                      <td className="p-3">{row.dueDate}</td>
                      <td className="p-3">{row.daysPastDue > 0 ? String(row.daysPastDue) + " يوم" : "غير متأخر"}</td>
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
