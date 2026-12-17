import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  VAULT_SPEND_ACTIONS,
  VAULT_TABS,
  categoryInTab,
  type VaultSpendAction,
  type VaultTabId,
} from "@shared/subscriptions-vault";
import { trpc } from "@/lib/trpc";

const ACTION_LABELS: Record<VaultSpendAction, string> = {
  renew: "تجديد",
  subscribe: "اشتراك",
  topup: "شحن رصيد",
  upgrade: "ترقية",
};

export default function SubscriptionsVaultPage() {
  const snapshot = trpc.subscriptionsVault.snapshot.useQuery(undefined, {
    retry: false,
    refetchOnWindowFocus: false,
  });
  const refresh = trpc.subscriptionsVault.refresh.useMutation({
    onSuccess: () => snapshot.refetch(),
  });
  const quote = trpc.subscriptionsVault.quote.useMutation();
  const authorize = trpc.subscriptionsVault.authorize.useMutation();
  const execute = trpc.subscriptionsVault.execute.useMutation();

  const [tab, setTab] = useState<VaultTabId>("all");
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<{
    itemId: string;
    title: string;
    currency: string;
    step: 1 | 2;
    action: VaultSpendAction;
    ceiling: string;
    amount: string;
    idempotencyKey: string;
    maxAllowedMinor: number | null;
  } | null>(null);

  const items = snapshot.data?.items ?? [];
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return items.filter(item => {
      if (!categoryInTab(item.category, tab)) return false;
      if (!needle) return true;
      return `${item.title} ${item.provider} ${item.slug} ${item.targetDomainOrAccount ?? ""}`.toLowerCase().includes(needle);
    });
  }, [items, query, tab]);

  if (snapshot.isLoading) {
    return (
      <main className="min-h-screen bg-slate-50 p-6" dir="rtl">
        <p className="text-sm font-bold text-slate-700">جارٍ قراءة الاشتراكات من قاعدة البيانات.</p>
      </main>
    );
  }

  if (snapshot.isError || !snapshot.data) {
    return (
      <main className="min-h-screen bg-slate-50 p-6" dir="rtl">
        <div className="mx-auto max-w-xl rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <h1 className="font-black text-red-900">تعذر قراءة خزينة الاشتراكات</h1>
          <p className="mt-2 text-sm text-red-700">لم تُعرض أرقام بديلة.</p>
          <button type="button" onClick={() => snapshot.refetch()} className="mt-4 rounded-xl bg-red-700 px-4 py-2 text-sm font-bold text-white">
            إعادة المحاولة
          </button>
        </div>
      </main>
    );
  }

  const counters = snapshot.data.counters;
  const liveChecks = refresh.data?.checks ?? snapshot.data.checks;

  const openDialog = (itemId: string, title: string, currency: string) => {
    setDialog({
      itemId,
      title,
      currency,
      step: 1,
      action: "renew",
      ceiling: "",
      amount: "",
      idempotencyKey: crypto.randomUUID(),
      maxAllowedMinor: null,
    });
    quote.reset();
    authorize.reset();
    execute.reset();
  };

  const submitCeiling = async () => {
    if (!dialog) return;
    const maxAllowedMinor = Number(dialog.ceiling);
    if (!Number.isInteger(maxAllowedMinor) || maxAllowedMinor < 0) return;
    const quoted = await quote.mutateAsync({
      idempotencyKey: dialog.idempotencyKey,
      itemId: dialog.itemId,
      actionType: dialog.action,
      quotedAmountMinor: maxAllowedMinor,
      maxAllowedMinor,
      currency: dialog.currency,
    });
    setDialog({ ...dialog, step: 2, maxAllowedMinor: quoted.maxAllowedMinor, amount: String(quoted.maxAllowedMinor) });
  };

  const submitApproval = async () => {
    if (!dialog || dialog.maxAllowedMinor == null) return;
    const amountMinor = Number(dialog.amount);
    const granted = await authorize.mutateAsync({ idempotencyKey: dialog.idempotencyKey });
    await execute.mutateAsync({
      idempotencyKey: dialog.idempotencyKey,
      token: granted.token,
      amountMinor,
    });
  };

  return (
    <main className="min-h-screen bg-slate-50 p-4 md:p-8" dir="rtl">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold text-blue-700">مركز استخبارات وحوكمة الاشتراكات</p>
            <h1 className="mt-1 text-2xl font-black text-slate-950">خزينة الاشتراكات</h1>
            <p className="mt-1 text-sm text-slate-600">الأرقام محسوبة من قاعدة البيانات. الفحص الخارجي للقراءة فقط.</p>
          </div>
          <Link to="/command" className="text-sm font-bold text-blue-700">العودة لمركز القيادة</Link>
        </header>

        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Counter label="الالتزام الشهري" value={counters.monthlyCommitmentSar} />
          <Counter label="تنتهي خلال 7 أيام" value={String(counters.expiringWithin7Days)} />
          <Counter label="أرصدة المحافظ" value={String(counters.walletBalanceHalalas)} />
          <Counter label="تنبيهات الدفع أو الشهادة" value={String(counters.alertCount)} />
        </section>

        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap gap-2" role="tablist">
            {VAULT_TABS.map(entry => (
              <button
                key={entry.id}
                type="button"
                role="tab"
                aria-selected={tab === entry.id}
                onClick={() => setTab(entry.id)}
                className={`rounded-full px-3 py-1.5 text-sm font-bold ${tab === entry.id ? "bg-slate-950 text-white" : "bg-white text-slate-700"}`}
              >
                {entry.label}
              </button>
            ))}
          </div>
          <input
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="بحث سريع"
            aria-label="بحث سريع"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm md:w-72"
          />
        </div>

        {visible.length === 0 ? (
          <p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">لا توجد اشتراكات مطابقة في قاعدة البيانات.</p>
        ) : (
          <section className="grid gap-4 md:grid-cols-2">
            {visible.map(item => {
              const receipt = item.lastReceipt;
              const check = liveChecks.find(row => row.connectorName === "domain-tls") ?? liveChecks[0];
              return (
                <article key={item.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-black text-slate-950">{item.title}</h2>
                      <p className="mt-1 text-sm text-slate-500">{item.provider} · {item.status}</p>
                    </div>
                    <p className="text-sm font-bold text-slate-800">{(item.normalizedMonthlySarHalalas / 100).toFixed(2)} ر.س</p>
                  </div>
                  <p className="mt-3 text-xs text-slate-500">{item.targetDomainOrAccount ?? item.slug}</p>
                  <p className="mt-2 text-sm text-slate-700">
                    فحص حي للقراءة فقط
                    {check ? ` · ${check.latencyMs} ms · ${check.status}` : receipt ? ` · ${receipt.latencyMs} ms · ${receipt.checkStatus}` : " · لا يوجد إيصال بعد"}
                  </p>
                  {receipt ? <p className="mt-1 break-all text-xs text-slate-500">إيصال {receipt.rawHash}</p> : null}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => refresh.mutate()}
                      disabled={refresh.isPending}
                      className="rounded-xl bg-slate-950 px-3 py-2 text-sm font-bold text-white disabled:opacity-60"
                    >
                      {refresh.isPending ? "جارٍ الفحص" : "فحص حي للقراءة فقط"}
                    </button>
                    <button
                      type="button"
                      onClick={() => openDialog(item.id, item.title, item.currency)}
                      className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-slate-800"
                    >
                      طلب تفويض تجديد/شراء
                    </button>
                  </div>
                </article>
              );
            })}
          </section>
        )}

        {refresh.isError ? <p className="text-sm font-bold text-red-700">تعذر الفحص الحي. لم يُسجَّل نجاح اتصال.</p> : null}

        {dialog ? (
          <div className="fixed inset-0 z-20 grid place-items-center bg-slate-950/40 p-4" role="dialog" aria-modal="true">
            <form
              className="w-full max-w-md rounded-2xl bg-white p-5"
              onSubmit={event => {
                event.preventDefault();
                if (dialog.step === 1) void submitCeiling();
                else void submitApproval();
              }}
            >
              <h2 className="font-black text-slate-950">{dialog.title}</h2>
              <p className="mt-1 text-sm text-slate-500">{dialog.step === 1 ? "حدد سقف المبلغ بالوحدة الصغرى." : `السقف المعتمد ${dialog.maxAllowedMinor}.`}</p>
              {dialog.step === 1 ? (
                <>
                  <label className="mt-4 block text-sm font-bold text-slate-700">
                    نوع الطلب
                    <select
                      value={dialog.action}
                      onChange={event => setDialog({ ...dialog, action: event.target.value as VaultSpendAction })}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"
                    >
                      {VAULT_SPEND_ACTIONS.map(action => <option key={action} value={action}>{ACTION_LABELS[action]}</option>)}
                    </select>
                  </label>
                  <label className="mt-3 block text-sm font-bold text-slate-700">
                    السقف
                    <input
                      inputMode="numeric"
                      value={dialog.ceiling}
                      onChange={event => setDialog({ ...dialog, ceiling: event.target.value })}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"
                    />
                  </label>
                </>
              ) : (
                <label className="mt-4 block text-sm font-bold text-slate-700">
                  المبلغ الفعلي
                  <input
                    inputMode="numeric"
                    value={dialog.amount}
                    onChange={event => setDialog({ ...dialog, amount: event.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"
                  />
                </label>
              )}
              {quote.isError || authorize.isError || execute.isError ? (
                <p className="mt-3 text-sm font-bold text-red-700">UNAUTHORIZED_SPEND_ATTEMPT</p>
              ) : null}
              {execute.data ? <p className="mt-3 text-sm font-bold text-green-700">سُجّل التفويض دون تنفيذ دفع.</p> : null}
              <div className="mt-4 flex gap-2">
                <button type="submit" className="rounded-xl bg-slate-950 px-3 py-2 text-sm font-bold text-white" disabled={quote.isPending || authorize.isPending || execute.isPending}>
                  {dialog.step === 1 ? "حفظ السقف" : "تأكيد التفويض"}
                </button>
                <button type="button" onClick={() => setDialog(null)} className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold">
                  إغلاق
                </button>
              </div>
            </form>
          </div>
        ) : null}
      </div>
    </main>
  );
}

function Counter({ label, value }: { label: string; value: string }) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-bold text-slate-500">{label}</p>
      <p className="mt-2 text-xl font-black text-slate-950">{value}</p>
    </article>
  );
}
