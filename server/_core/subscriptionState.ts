/** One entitlement decision for activation, the subscription API and operational data. */
export type SubscriptionRow = {
  plan_code?: string | null;
  status?: string | null;
  trial_start?: Date | string | null;
  trial_end?: Date | string | null;
  auto_renew?: boolean | null;
};

export function effectiveSubscription(
  row: SubscriptionRow | undefined,
  now = Date.now()
) {
  const stored = row
    ? String(row.status ?? "PENDING")
    : "SUBSCRIPTION_REQUIRED";
  const trial = stored === "TRIAL";
  const end = row?.trial_end ? new Date(row.trial_end) : undefined;
  const validEnd = end && Number.isFinite(end.getTime()) ? end : null;
  const remaining = validEnd ? validEnd.getTime() - now : 0;
  const entitled = stored === "ACTIVE" || (trial && remaining > 0);
  const paymentRequiredNow =
    stored === "PAST_DUE" || (trial && !!validEnd && remaining <= 0);
  return {
    status: paymentRequiredNow
      ? "PAYMENT_REQUIRED"
      : trial && !validEnd
        ? "UNAVAILABLE"
        : stored,
    entitled,
    trialEndsAt: validEnd?.toISOString() ?? null,
    daysRemaining: trial && entitled ? Math.ceil(remaining / 86_400_000) : 0,
    paymentRequiredNow,
  };
}
