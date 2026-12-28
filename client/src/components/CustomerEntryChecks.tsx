import { useEffect, useState } from "react";
import { readEntrySummary, type EntrySummary } from "@/lib/firstCustomerChecks";

export function CustomerEntryChecks({ onRefresh, refreshLabel = "إعادة الفحص" }: {
  onRefresh?: () => void;
  refreshLabel?: string;
} = {}) {
  const [round, setRound] = useState(0);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [result, setResult] = useState<EntrySummary | null>(null);
  useEffect(() => {
    let current = true;
    const request = new AbortController();
    const timeout = window.setTimeout(() => request.abort(), 8000);
    void readEntrySummary(request.signal)
      .then(next => {
        if (current) {
          setCheckedAt(new Date().toISOString());
          setResult(next);
        }
      })
      .finally(() => window.clearTimeout(timeout));
    return () => {
      current = false;
      window.clearTimeout(timeout);
      request.abort();
    };
  }, [round]);
  return (
    <section
      dir="rtl"
      className="hrb-card space-y-4 p-5"
      aria-labelledby="new-customer-title"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="new-customer-title" className="text-lg font-bold">
          دخول أول عميل
        </h2>
        <button
          type="button"
          disabled={!result}
          onClick={() => {
            onRefresh?.();
            setResult(null);
            setRound(r => r + 1);
          }}
          className="min-h-11 rounded-xl border border-border px-4 text-sm font-semibold disabled:opacity-60"
        >
          {result ? refreshLabel : "جارٍ الفحص…"}
        </button>
      </div>
      {result && checkedAt && (
        <p role="status" className="text-sm text-muted-foreground">
          وقت الفحص بتوقيت الرياض{" "}
          <time dateTime={checkedAt}>{new Date(checkedAt).toLocaleString("ar-SA-u-ca-gregory", { timeZone: "Asia/Riyadh" })}</time>
        </p>
      )}
      {result && (
        <dl
          className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
          aria-live="polite"
        >
          {result.checks.map(c => (
            <div key={c.label} className="rounded-xl border border-border p-3">
              <dt className="text-sm text-muted-foreground">{c.label}</dt>
              <dd
                className={
                  c.ok === true
                    ? "mt-1 font-semibold"
                    : "mt-1 font-semibold text-amber-700 dark:text-amber-300"
                }
              >
                {c.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <p className="text-sm leading-7 text-muted-foreground">
        إصدار الخدمة <bdi>{result?.release ?? "غير متحقق"}</bdi>. يصف الفحص
        إعدادات الموقع. تأكيد الدخول يحتاج جلسة مشترك مستقلة، وتحتاج بيانات
        التشغيل إلى اعتماد لكل منشأة.
      </p>
      <a
        className="inline-block font-semibold text-primary underline"
        href="/admin/tenants"
      >
        مراجعة طلبات المنشآت
      </a>
    </section>
  );
}
