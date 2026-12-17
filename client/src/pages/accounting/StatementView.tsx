import { useState } from "react";
import { trpc } from "@/lib/trpc";

type Period = { from: string; to: string };
type ViewScope = { period: Period; session: string };
const queryOptions = { retry: false, gcTime: 0, refetchOnMount: "always" } as const;
const field = "mt-1 min-h-11 w-full rounded-lg border bg-background px-3 text-sm";
const button = "min-h-11 rounded-lg border px-4 text-sm disabled:opacity-40";
const card = "rounded-xl border bg-card p-4 space-y-4";
const statusText = { paid: "مدفوعة", sent: "مرسلة", overdue: "متأخرة" };

function money(value: string | null) {
  if (value === null) return "غير مسجلة";
  const [units, fraction = ""] = value.split(".");
  return units.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + "." + fraction.padEnd(2, "0");
}
function balance(value: string) {
  if (/^-?0+(\.0+)?$/.test(value)) return "0.00";
  return value.startsWith("-") ? money(value.slice(1)) + " دائن" : money(value) + " مدين";
}
function Wait() {
  return <p role="status" className="p-3 text-muted-foreground">جارٍ تحميل السجلات…</p>;
}
function ErrorBox({ retry }: { retry: () => void }) {
  return <div role="alert" className="rounded-lg border border-red-300 p-3">
    تعذرت قراءة السجلات لهذه الجلسة.
    <button type="button" className="mx-3 underline" onClick={retry}>إعادة المحاولة</button>
  </div>;
}
function Totals({ values }: { values: [string, string][] }) {
  return <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
    {values.map(([key, value]) => <div key={key} className="rounded-lg bg-muted/50 p-3">
      <dt className="text-xs text-muted-foreground">{key}</dt>
      <dd className="mt-2 break-words font-semibold tabular-nums"><bdi>{value}</bdi></dd>
    </div>)}
  </dl>;
}
function Pages({ page, total, update }: {page: number; total: number; update: (n: number) => void}) {
  if (total <= 25 && page === 1) return null;
  return <div className="flex items-center justify-between gap-2">
    <button type="button" className={button} disabled={page === 1} onClick={() => update(page-1)}>السابق</button>
    <span className="text-sm">الصفحة {page} من {Math.max(1,Math.ceil(total/25))}</span>
    <button type="button" className={button} disabled={page*25 >= total} onClick={() => update(page+1)}>التالي</button>
  </div>;
}

function Entries({ period, session, accountId }: ViewScope & {accountId: number}) {
  const [page, setPage] = useState(1);
  const q = trpc.accounting.postedStatement.useQuery({ ...period, accountId, page }, queryOptions);
  if (q.isFetching || q.isPending) return <Wait />;
  if (q.isError || !q.data || q.data.session !== session) return <ErrorBox retry={() => void q.refetch()} />;
  const data = q.data;
  return <>
    <Totals values={[
      ["رصيد أول الفترة",balance(data.opening)],["إجمالي المدين",money(data.debit)],
      ["إجمالي الدائن",money(data.credit)],["رصيد آخر الفترة",balance(data.closing)],
    ]} />
    {!data.lines.length ? <p role="status">{data.total ? "لا توجد قيود في هذه الصفحة." : "لا توجد حركات مرحّلة لهذا الحساب في الفترة."}</p> :
      <div className="overflow-x-auto"><table className="w-full text-right text-sm">
        <caption className="pb-3 text-right">الحركات المرحّلة في الفترة ({data.total})</caption>
        <thead><tr>{["التاريخ","القيد","البيان","مدين","دائن"].map(t=><th className="p-2" key={t}>{t}</th>)}</tr></thead>
        <tbody>{data.lines.map(row => <tr key={row.id} className="border-t">
          <td className="whitespace-nowrap p-2" dir="ltr">{row.day}</td><td className="p-2"><bdi>{row.entry}</bdi></td>
          <td className="min-w-40 break-words p-2">{row.description}</td>
          <td className="p-2 tabular-nums" dir="ltr">{money(row.debit)}</td>
          <td className="p-2 tabular-nums" dir="ltr">{money(row.credit)}</td>
        </tr>)}</tbody>
      </table></div>}
    <Pages page={page} total={data.total} update={setPage} />
  </>;
}

function Ledger({ title, scope }: {title: string; scope: ViewScope}) {
  const [selected, choose] = useState("");
  const q = trpc.accounting.statementAccounts.useQuery({}, queryOptions);
  const account = q.data?.accounts.find(row => String(row.id) === selected);
  return <section className={card}>
    <h2 className="text-lg font-bold">{title}</h2>
    {q.isFetching || q.isPending ? <Wait /> :
      q.isError || !q.data || q.data.session !== scope.session ? <ErrorBox retry={() => void q.refetch()} /> :
      !q.data.accounts.length ? <p role="status">دليل الحسابات فارغ لهذه المنشأة.</p> :
      <>
        <label className="block text-sm">اختر الحساب من دليل المنشأة
          <select value={account ? selected : ""} className={field} onChange={e => choose(e.target.value)}>
            <option value="">اختر حسابًا لعرض قيوده</option>
            {q.data.accounts.map(row => <option key={row.id} value={row.id}>{row.code} · {row.name}{row.active ? "" : " (غير نشط)"}</option>)}
          </select>
        </label>
        {account && <Entries key={[account.id,scope.period.from,scope.period.to].join("/")} {...scope} accountId={account.id} />}
      </>}
  </section>;
}

function InvoiceTax({ session, period }: ViewScope) {
  const [page, setPage] = useState(1);
  const q = trpc.accounting.invoiceTaxes.useQuery({...period, page}, queryOptions);
  if (q.isFetching || q.isPending) return <Wait />;
  if (q.isError || !q.data || q.data.session !== session) return <ErrorBox retry={() => void q.refetch()} />;
  const data = q.data;
  return <section className={card}>
    <h2 className="text-lg font-bold">الضريبة المسجلة في الفواتير</h2>
    <p className="text-sm text-muted-foreground">حسب تاريخ إنشاء الفاتورة، مع استبعاد المسودات والملغاة. الإجمالي يشمل القيم المسجّلة فقط.</p>
    {data.total === 0 ? <p role="status">لا توجد فواتير مرسلة أو مدفوعة أو متأخرة في الفترة.</p> :
      <>
        <Totals values={[["الفواتير",String(data.total)],["ضريبة مسجّلة",money(data.recorded)],["بلا قيمة ضريبية مسجّلة",String(data.missing)]]} />
        {data.missing > 0 && <p role="status" className="text-sm">بعض القيم مفقودة. راجع الفواتير قبل الاعتماد على المجموع.</p>}
        <div className="overflow-x-auto"><table className="w-full text-right text-sm">
          <thead><tr>{["التاريخ","الفاتورة","الحالة","المبلغ","الضريبة"].map(t=><th className="p-2" key={t}>{t}</th>)}</tr></thead>
          <tbody>{data.lines.map(row => <tr key={row.id} className="border-t">
            <td className="whitespace-nowrap p-2" dir="ltr">{row.day}</td>
            <td className="p-2"><bdi>{row.number}</bdi></td><td className="p-2">{statusText[row.status]}</td>
            <td className="p-2 tabular-nums"><bdi>{money(row.amount)}</bdi></td>
            <td className="p-2 tabular-nums"><bdi>{money(row.tax)}</bdi></td>
          </tr>)}</tbody>
        </table></div>
      </>}
    <Pages page={page} total={data.total} update={setPage} />
  </section>;
}

function initialPeriod() {
  const to = new Intl.DateTimeFormat("sv-SE", {timeZone:"Asia/Riyadh", year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  return {from: to.slice(0,7)+"-01", to};
}
export default function StatementView({ title, note, ledgers, invoices = false }: {
  title: string; note: string; ledgers: string[]; invoices?: boolean;
}) {
  const auth = trpc.auth.me.useQuery(undefined, {retry:false});
  const [period, setPeriod] = useState(initialPeriod);
  const [draft, edit] = useState(period);
  const valid = !!draft.from && !!draft.to && draft.from <= draft.to;
  if (auth.isPending || auth.isFetching) return <Wait />;
  if (auth.isError || !auth.data) return <ErrorBox retry={() => void auth.refetch()} />;
  const session = JSON.stringify([auth.data.tenantId,auth.data.id]);
  const scope = {period, session};
  return <main dir="rtl" className="space-y-5 p-4 md:p-6">
    <header>
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{note}</p>
    </header>
    <form onSubmit={e => { e.preventDefault(); if (valid) setPeriod(draft); }}
      className="grid gap-3 rounded-xl border p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <label className="min-w-0 text-sm">من تاريخ
        <input type="date" className={field} required value={draft.from} onChange={e=>edit({...draft,from:e.target.value})}/>
      </label>
      <label className="min-w-0 text-sm">إلى تاريخ
        <input type="date" className={field} required value={draft.to} onChange={e=>edit({...draft,to:e.target.value})}/>
      </label>
      <button type="submit" className={button+" bg-primary text-primary-foreground"} disabled={!valid}>عرض الفترة</button>
      {!valid && <p role="alert" className="text-red-700 sm:col-span-3">تحقق من تاريخي البداية والنهاية وترتيبهما.</p>}
    </form>
    <p className="text-sm" aria-live="polite">الفترة المعروضة من <bdi>{period.from}</bdi> إلى <bdi>{period.to}</bdi> · المبالغ بالريال</p>
    {invoices && <InvoiceTax key={[session,period.from,period.to].join("/")} {...scope} />}
    {ledgers.map(name => <Ledger key={session+name} scope={scope} title={name} />)}
  </main>;
}
