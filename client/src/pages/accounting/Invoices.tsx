import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { printRows, downloadRows } from "@/finance/reportTools.mjs";
import { Input } from "@/components/ui/input";

const statuses: Record<string, string> = {
  paid: "مدفوعة", sent: "مرسلة", overdue: "متأخرة", cancelled: "ملغاة", draft: "مسودة", partial: "جزئية",
};
const states: Record<string, string> = {
  excluded: "مستبعدة", excess: "تحصيل زائد", covered: "مغطاة", partial: "دفعة جزئية", unmatched: "لا تحصيل مرتبط",
};
const button = "rounded-lg border bg-background px-3 py-2 text-sm font-medium text-primary disabled:opacity-40";
const headings = ["رقم الفاتورة", "العميل", "المبلغ", "الضريبة", "الإجمالي", "المحصّل", "الفارق المتبقي", "الزائد", "حالة الفاتورة", "مقارنة الدفعات", "الاستحقاق", "الإنشاء"];
type Invoice = {
  id: number; invoiceNumber: string; customerName: string | null;
  amount: string; tax: string; gross: string; received: string; remaining: string | null; excess: string;
  status: string; paymentState: string; dueDate: string | null; createdAt: string;
};
function invoiceValues(row: Invoice) {
  return [row.invoiceNumber, row.customerName ?? "—", row.amount, row.tax, row.gross, row.received,
    row.remaining ?? "—", row.excess, statuses[row.status] ?? row.status, states[row.paymentState] ?? "غير متحقق",
    row.dueDate ?? "—", row.createdAt];
}

function Actions({ title, table }: { title: string; table: string[][] }) {
  const [error, setError] = useState(false);
  function run(action: typeof printRows) {
    try { setError(false); action(title, table); } catch { setError(true); }
  }
  return <div className="flex flex-wrap items-center gap-2">
    <button type="button" className={button} onClick={() => run(downloadRows)}>تنزيل Excel</button>
    <button type="button" className={button} onClick={() => run(printRows)}>طباعة أو حفظ PDF</button>
    {error && <p role="alert">تعذر تصدير البيانات. أعد المحاولة.</p>}
  </div>;
}

function Grid({ rows }: { rows: string[][] }) {
  return <div className="overflow-x-auto rounded-xl border">
    <table className="w-full text-right text-sm">
      <thead className="bg-muted"><tr>{rows[0].map(label => <th key={label} className="whitespace-nowrap p-3">{label}</th>)}</tr></thead>
      <tbody>{rows.slice(1).map((row, i) => <tr key={i} className="border-t">
        {row.map((value, j) => <td key={j} className="p-3" dir="auto">{value}</td>)}
      </tr>)}</tbody>
    </table>
  </div>;
}

function Details({ invoice }: { invoice: Invoice }) {
  const query = trpc.invoices.details.useQuery({ invoiceId: invoice.id }, { retry: 1 });
  if (query.isError) return <p role="alert">{query.error.message}</p>;
  if (!query.data) return <p role="status">جارٍ تحميل الدفعات والبنود…</p>;
  const payments = [
    ["التاريخ", "مرجع الدفعة", "الوسيلة", "المبلغ", "أمر البيع"],
    ...query.data.payments.map(p => [p.date ?? "غير متحقق", p.reference, p.method, p.amount, p.orderNumber ?? "—"]),
  ];
  const items = [
    ["أمر البيع", "البيان", "الكمية", "المرتجع", "سعر الوحدة", "الخصم", "الضريبة %", "إجمالي البند"],
    ...query.data.items.map(l => [l.orderNumber, l.description, l.quantity, l.returned, l.price, l.discount, l.vatRate, l.total]),
  ];
  const title = "مراجعة الفاتورة " + invoice.invoiceNumber.replace(/[^\p{Letter}\p{Number}_.-]/gu, "_");
  const table = [headings, invoiceValues(invoice), ["الدفعات المحصلة بالريال"], ...payments, ["بنود أوامر البيع المرتبطة بالدفعات"], ...items];
  return <section className="space-y-3 rounded-xl border bg-muted/30 p-4">
    <h2 className="font-bold">مراجعة الفاتورة {invoice.invoiceNumber}</h2>
    <p>المحصّل {invoice.received} ر.س · الفارق المتبقي {invoice.remaining ?? "—"} · الزائد {invoice.excess}</p>
    {invoice.status === "paid" && ["partial", "unmatched"].includes(invoice.paymentState) &&
      <p role="alert" className="text-amber-800">حالة الفاتورة مدفوعة والدفعات المربوطة لا تغطي كامل المبلغ. تحقّق من الربط قبل المطالبة.</p>}
    <h3 className="font-semibold">الدفعات المحصّلة بالريال</h3>
    {payments.length > 1 ? <Grid rows={payments} /> : <p>لا توجد دفعة محصّلة مرتبطة بهذه الفاتورة.</p>}
    <h3 className="font-semibold">بنود أوامر البيع المرتبطة بالدفعات</h3>
    {items.length > 1 ? <><p className="text-sm">تخص البنود أمر البيع كاملًا وقد تختلف قيمته عن قيمة الفاتورة.</p><Grid rows={items} /></>
      : <p>لم يتوفر أمر بيع ببنود مرتبطة بالدفعات.</p>}
    <Actions title={title} table={table} />
  </section>;
}

type Line = { label: string; quantity: string; price: string; discount: string; tax: string };
function blank(): Line { return { label: "", quantity: "1", price: "", discount: "0", tax: "0" }; }
function digits(value: string) {
  return value.trim().replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 1632)).replace("٫", ".");
}
function halalas(value: string) {
  const n = digits(value);
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(n)) return null;
  const [a, b = ""] = n.split(".");
  return BigInt(a) * 100n + BigInt(b.padEnd(2, "0"));
}
function amount(line: Line) {
  const qty = digits(line.quantity);
  const price = halalas(line.price), discount = halalas(line.discount), tax = halalas(line.tax);
  if (!line.label.trim() || !/^[1-9]\d{0,5}$/.test(qty) || price === null || discount === null || tax === null) return null;
  const base = BigInt(qty) * price - discount;
  return base < 0n ? null : base + tax;
}
function money(n: bigint) { return String(n / 100n) + "." + String(n % 100n).padStart(2, "0"); }

function Draft() {
  const [customer, setCustomer] = useState("");
  const [due, setDue] = useState("");
  const [lines, setLines] = useState<Line[]>([blank()]);
  const values = lines.map(amount);
  const total = values.reduce<bigint>((a, v) => a + (v ?? 0n), 0n);
  const valid = customer.trim() && !values.includes(null) && total > 0n;
  const fields: Array<[keyof Line, string]> = [["label", "البيان"], ["quantity", "عدد الوحدات"], ["price", "سعر الوحدة"], ["discount", "خصم البند"], ["tax", "مبلغ ضريبة البند"]];
  const table = [["مسودة محلية غير صادرة", customer, "الاستحقاق", due || "—"], [...fields.map(f => f[1]), "الإجمالي"],
    ...lines.map((line, i) => [...fields.map(([key]) => line[key]), money(values[i] ?? 0n)]), ["المجموع بالريال", money(total)]];
  return <details className="hrb-card p-4">
    <summary className="cursor-pointer font-bold">إعداد مسودة فاتورة محلية</summary>
    <p className="my-3 text-sm">تبقى المسودة في الذاكرة حتى مغادرة الصفحة. يمكن تعديل البنود وتنزيل نسخة للمراجعة. لا تُسجل فاتورة أو دفعة. أدخل الضريبة بالريال لكل بند.</p>
    <div className="mb-3 grid gap-2 sm:grid-cols-2">
      <label>اسم العميل<Input maxLength={150} value={customer} onChange={e => setCustomer(e.target.value)} /></label>
      <label>الاستحقاق الاختياري<Input type="date" value={due} onChange={e => setDue(e.target.value)} /></label>
    </div>
    {lines.map((line, i) => <fieldset key={i} className="my-3 grid grid-cols-2 gap-2 rounded-xl border p-3 text-sm md:grid-cols-5">
      <legend>بند {i + 1}</legend>
      {fields.map(([key, label]) => <label key={key}>{label}
        <Input inputMode={key === "label" ? "text" : "decimal"} maxLength={key === "label" ? 200 : 16}
          value={line[key]} onChange={e => setLines(lines.map((r, index) => index === i ? { ...r, [key]: e.target.value } : r))} />
      </label>)}
      <span className="col-span-2">{values[i] === null ? "أكمل البيان والكمية الصحيحة والمبالغ. لا يتجاوز الخصم قيمة البند." : money(values[i]!) + " ر.س"}</span>
      {lines.length > 1 && <button type="button" className={button} onClick={() => setLines(lines.filter((_, j) => j !== i))}>إزالة البند</button>}
    </fieldset>)}
    <button type="button" className={button} disabled={lines.length >= 100} onClick={() => setLines([...lines, blank()])}>إضافة بند</button>
    {valid && <><p className="my-3 font-bold">الإجمالي {money(total)} ر.س</p><Actions title="مسودة فاتورة محلية غير صادرة" table={table} /></>}
  </details>;
}

export default function InvoicesPage() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [selection, setSelection] = useState<number | null>(null);
  const { data, isLoading, isError, refetch } = trpc.invoices.list.useQuery({ page, limit: 20, search, status });
  const selected = data?.data.find(i => i.id === selection);
  function go(n: number) { setSelection(null); setPage(n); }

  return <main dir="rtl" className="space-y-4 p-4">
    <h1 className="text-2xl font-bold">الفواتير والتحصيل</h1>
    <p className="text-sm text-muted-foreground">المبالغ بالريال. الفارق محسوب من التحصيلات المرتبطة فقط. راجع أي اختلاف مع حالة الفاتورة قبل المطالبة.</p>
    <Draft />
    <div className="flex flex-wrap gap-2">
      <Input className="min-w-48 flex-1" aria-label="البحث بالفاتورة أو العميل" placeholder="رقم الفاتورة أو العميل" maxLength={120}
        value={search} onChange={e => { setSearch(e.target.value); go(1); }} />
      <select aria-label="تصفية الفواتير" className={button} value={status} onChange={e => { setStatus(e.target.value); go(1); }}>
        <option value="">كل الحالات</option>
        {Object.entries(statuses).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        <option value="excess">تحصيل زائد</option><option value="unmatched">بلا تحصيل مرتبط</option>
      </select>
    </div>
    {isLoading ? <p>جارٍ تحميل الفواتير…</p> : isError ? <button className={button} onClick={() => void refetch()}>تعذّر تحميل الفواتير. إعادة المحاولة</button> : data && <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>{data.total} فاتورة · صفحة {page}</span>
        {!!data.data.length && <Actions title={`الفواتير المعروضة صفحة ${page}`} table={[headings, ...data.data.map(invoiceValues)]} />}
      </div>
      {selected && <Details key={selected.id} invoice={selected} />}
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full text-right text-sm">
          <thead className="bg-muted"><tr><th className="p-3">مراجعة</th>{headings.map(h => <th key={h} className="whitespace-nowrap p-3">{h}</th>)}</tr></thead>
          <tbody>{data.data.map(inv => <tr key={inv.id} className="border-t">
            <td className="p-2"><button type="button" className={button} aria-expanded={selection === inv.id}
              onClick={() => setSelection(selection === inv.id ? null : inv.id)}>{selection === inv.id ? "إخفاء" : "التفاصيل"}</button></td>
            {invoiceValues(inv).map((value, i) => <td key={i} className="whitespace-nowrap p-3" dir="auto">{value}</td>)}
          </tr>)}</tbody>
        </table>
        {!data.data.length && <p className="p-4">لا توجد فواتير بهذه الخيارات.</p>}
      </div>
      <nav className="flex gap-3" aria-label="صفحات الفواتير">
        <button className={button} disabled={page === 1} onClick={() => go(page - 1)}>السابق</button>
        <button className={button} disabled={page * 20 >= data.total} onClick={() => go(page + 1)}>التالي</button>
      </nav>
    </>}
  </main>;
}
