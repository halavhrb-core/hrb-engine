import { trpc } from "@/lib/trpc";
import {
  isExplicitTaxLiabilityAccount,
  parseVerifiedTaxLedgerBalance,
} from "@shared/accounting-tax-ledger";

const number = new Intl.NumberFormat("ar-SA", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export default function TaxZakat() {
  const query = trpc.accounting.getAccounts.useQuery({ type: "liability" }, { retry: 1 });
  const accounts = (query.data ?? []).filter(isExplicitTaxLiabilityAccount);

  return (
    <main className="space-y-5 p-4 md:p-6" dir="rtl">
      <header>
        <h1 className="text-2xl font-bold">الضرائب والزكاة</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          يعرض أرصدة حسابات الالتزام الضريبي المصنفة صراحةً من القيود المرحلة.
        </p>
      </header>

      <aside className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        إقرارات ضريبة القيمة المضافة والزكاة وحساب المدخلات والمخرجات والإرسال إلى ZATCA غير منفذة؛ هذه الصفحة ليست إقرارًا ضريبيًا ولا إثبات امتثال.
      </aside>

      {query.isLoading ? <p>جارٍ قراءة حسابات الالتزام الضريبي…</p> : null}
      {query.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
          تعذر التحقق من حسابات الالتزام الضريبي؛ لم تُعرض أرقام بديلة.
          <button className="mr-3 underline" onClick={() => query.refetch()}>إعادة المحاولة</button>
        </div>
      ) : null}

      {!query.isLoading && !query.isError && accounts.length === 0 ? (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">
          لا توجد حسابات التزام ضريبي مصنفة صراحةً. الرصيد الضريبي غير متحقق.
        </p>
      ) : null}

      <section className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {accounts.map(account => {
          const balance = parseVerifiedTaxLedgerBalance(account.balance);
          return (
            <article key={account.id} className="rounded-xl border bg-card p-4">
              <p className="text-xs text-muted-foreground">{account.code}</p>
              <h2 className="mt-1 font-bold">{account.name}</h2>
              <p className="mt-4 text-sm text-muted-foreground">رصيد الالتزام من القيود المرحلة</p>
              <p className="mt-1 text-xl font-bold">{balance === null ? "—" : number.format(balance)}</p>
              {balance === null ? (
                <p className="mt-1 text-xs text-amber-700">القيمة غير متحققة ولم تُحوّل إلى صفر.</p>
              ) : null}
            </article>
          );
        })}
      </section>
    </main>
  );
}
