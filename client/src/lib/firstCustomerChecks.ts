type Json = Record<string, any>;
export type EntryCheck = { label: string; value: string; ok: boolean | null };
export type EntrySummary = { checks: EntryCheck[]; release: string | null };

export function summarizeEntry(
  ready?: Json,
  providers?: Json,
  methods?: Json,
  terms?: Json
): EntrySummary {
  const checks: EntryCheck[] = [];
  function add(label: string, flag: unknown, yes: string, no: string) {
    const ok = typeof flag === "boolean" ? flag : null;
    checks.push({
      label,
      ok,
      value: ok === null ? "غير متحقق" : ok ? yes : no,
    });
  }
  const dependencies = Array.isArray(ready?.dependencies)
    ? ready.dependencies
    : [];
  const db = dependencies.find(d => d?.name === "database")?.state;
  add(
    "قاعدة البيانات",
    typeof db === "string" ? db === "ok" : null,
    "تستجيب",
    "تحتاج مراجعة"
  );
  add(
    "التجربة المجانية",
    terms?.planCode === "FULL_PLATFORM_TRIAL"
      ? terms.trialDays === 30 &&
          terms.paymentMethodRequiredDuringTrial === false &&
          terms.autoRenew === false &&
          terms.priceDuringTrial === 0 &&
          terms.explicitAcceptanceRequired === true
      : null,
    "30 يومًا بموافقة العميل",
    "راجع الشروط"
  );
  add("Google", providers?.google?.configured, "مهيأ للتسجيل", "غير مهيأ");
  add(
    "Microsoft",
    providers?.microsoft?.configured,
    "مهيأ للتسجيل",
    "غير مهيأ"
  );
  add("رمز البريد", methods?.emailOtp?.configured, "الإرسال مهيأ", "غير مهيأ");
  add("رمز الجوال", methods?.phoneOtp?.configured, "الدخول مهيأ", "غير مهيأ");
  const release = ready?.release?.commit;
  return {
    checks,
    release:
      typeof release === "string" && /^[a-f0-9]{40}$/.test(release)
        ? release.slice(0, 12)
        : null,
  };
}

// Each read is independent. A ledger outage must not hide healthy sign-in methods.
// No credentials, OAuth requests, OTP delivery or customer data are involved.
export async function readEntrySummary(signal: AbortSignal) {
  const read = async (path: string): Promise<Json | undefined> => {
    try {
      const response = await fetch(path, {
        signal,
        cache: "no-store",
        redirect: "error",
        credentials: "omit",
      });
      if (!response.ok && !(path === "/ready" && response.status === 503))
        return;
      return await response.json();
    } catch {
      return;
    }
  };
  return summarizeEntry(
    ...(await Promise.all([
      read("/ready"),
      read("/api/auth/providers"),
      read("/api/auth/methods"),
      read("/api/subscription/policy"),
    ] as const))
  );
}
