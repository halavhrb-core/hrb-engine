export const PAYMENT_SIMULATION_RESULTS = [
  "SUCCESS",
  "DECLINED",
  "CANCELLED",
  "TIMEOUT",
  "DISCONNECTED",
] as const;

export const PAYMENT_SIMULATION_STATES = [
  "REQUESTED",
  "APPROVED",
  "DECLINED",
  "CANCELLED",
  "UNKNOWN",
] as const;

export type PaymentSimulationResult = (typeof PAYMENT_SIMULATION_RESULTS)[number];
export type PaymentSimulationState = (typeof PAYMENT_SIMULATION_STATES)[number];

export type PaymentSimulationIdentity = {
  tenantId: string;
  orderId: string;
  terminalId: string;
  idempotencyKey: string;
  amountMinor: number;
  currency: string;
};

export type PaymentSimulationListWindow = {
  limit: number;
  beforeCreatedAt?: string;
  beforePaymentAttemptId?: string;
};

const SAFE_REFERENCE = /^[A-Za-z0-9][A-Za-z0-9_.:@/-]{2,127}$/;

export function assertPaymentSimulationIdentity(input: PaymentSimulationIdentity): void {
  if (!input.tenantId || input.tenantId.length > 64) throw new Error("PAYMENT_SIMULATION_TENANT_INVALID");
  if (!SAFE_REFERENCE.test(input.orderId)) throw new Error("PAYMENT_SIMULATION_ORDER_INVALID");
  if (!SAFE_REFERENCE.test(input.terminalId)) throw new Error("PAYMENT_SIMULATION_TERMINAL_INVALID");
  if (!SAFE_REFERENCE.test(input.idempotencyKey)) throw new Error("PAYMENT_SIMULATION_IDEMPOTENCY_KEY_INVALID");
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor < 0) throw new Error("PAYMENT_SIMULATION_AMOUNT_INVALID");
  if (!/^[A-Z]{3}$/.test(input.currency)) throw new Error("PAYMENT_SIMULATION_CURRENCY_INVALID");
}

export function normalizePaymentSimulationListWindow(input: PaymentSimulationListWindow) {
  if (!Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > 50) {
    throw new Error("PAYMENT_SIMULATION_LIST_LIMIT_INVALID");
  }
  const hasCreatedAt = input.beforeCreatedAt !== undefined;
  const hasAttemptId = input.beforePaymentAttemptId !== undefined;
  if (hasCreatedAt !== hasAttemptId) throw new Error("PAYMENT_SIMULATION_LIST_CURSOR_INCOMPLETE");
  if (!hasCreatedAt) return { limit: input.limit };

  const parsed = new Date(input.beforeCreatedAt!);
  if (!Number.isFinite(parsed.getTime())) throw new Error("PAYMENT_SIMULATION_LIST_CURSOR_TIME_INVALID");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.beforePaymentAttemptId!)) {
    throw new Error("PAYMENT_SIMULATION_LIST_CURSOR_ATTEMPT_INVALID");
  }
  return {
    limit: input.limit,
    beforeCreatedAt: parsed.toISOString(),
    beforePaymentAttemptId: input.beforePaymentAttemptId!,
  };
}

export function stateForPaymentSimulationResult(result: PaymentSimulationResult): PaymentSimulationState {
  if (result === "SUCCESS") return "APPROVED";
  if (result === "DECLINED") return "DECLINED";
  if (result === "CANCELLED") return "CANCELLED";
  return "UNKNOWN";
}

export function assertPaymentSimulationTransition(
  current: PaymentSimulationState,
  result: PaymentSimulationResult,
): PaymentSimulationState {
  const next = stateForPaymentSimulationResult(result);
  if (current === "REQUESTED") return next;
  if (current === "UNKNOWN" && ["APPROVED", "DECLINED", "CANCELLED"].includes(next)) return next;
  if (current === next && current !== "UNKNOWN") return next;
  throw new Error("PAYMENT_SIMULATION_TERMINAL_STATE_CONFLICT");
}

export function assertPaymentSimulationReceiptAllowed(state: PaymentSimulationState): void {
  if (state === "UNKNOWN") throw new Error("PAYMENT_SIMULATION_RESULT_UNKNOWN");
  if (state !== "APPROVED") throw new Error("PAYMENT_SIMULATION_NOT_APPROVED");
}

export function classifyPaymentSimulationReplay(
  stored: PaymentSimulationIdentity & { requestSha256: string },
  incoming: PaymentSimulationIdentity & { requestSha256: string },
): "REPLAY" | "NEW" {
  if (stored.tenantId !== incoming.tenantId || stored.idempotencyKey !== incoming.idempotencyKey) return "NEW";
  const same = stored.requestSha256 === incoming.requestSha256
    && stored.orderId === incoming.orderId
    && stored.terminalId === incoming.terminalId
    && stored.amountMinor === incoming.amountMinor
    && stored.currency === incoming.currency;
  if (!same) throw new Error("PAYMENT_SIMULATION_IDEMPOTENCY_CONFLICT");
  return "REPLAY";
}
