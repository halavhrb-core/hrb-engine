export type CurrencyCode = string & { readonly __currencyCode: unique symbol };

export interface Money {
  readonly amount: string;
  readonly currency: CurrencyCode;
}

export interface DomainEvent {
  readonly id: string;
  readonly tenantId: string;
  readonly occurredAt: string;
  readonly type: string;
}

export type JournalStatus = "draft" | "posted" | "reversed";
export type PeriodStatus = "open" | "closed";

export interface JournalLine {
  readonly accountId: string;
  readonly debitMinor: bigint;
  readonly creditMinor: bigint;
  readonly currency: CurrencyCode;
  readonly costCenterId?: string;
}

export interface JournalEntry {
  readonly id: string;
  readonly tenantId: string;
  readonly periodId: string;
  readonly occurredOn: string;
  readonly description: string;
  readonly status: JournalStatus;
  readonly lines: readonly JournalLine[];
  readonly postedAt?: string;
  readonly reversalOfId?: string;
}

export class AccountingRuleError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "AccountingRuleError";
  }
}

function freezeEntry(entry: JournalEntry): JournalEntry {
  const lines = entry.lines.map((line) => Object.freeze({ ...line }));
  return Object.freeze({ ...entry, lines: Object.freeze(lines) });
}

export function createDraft(input: Omit<JournalEntry, "status" | "postedAt">): JournalEntry {
  if (input.lines.length < 2) {
    throw new AccountingRuleError("ENTRY_MINIMUM_LINES", "A journal entry requires at least two lines");
  }
  for (const line of input.lines) {
    const oneSideOnly = (line.debitMinor > 0n) !== (line.creditMinor > 0n);
    if (!oneSideOnly) {
      throw new AccountingRuleError("LINE_ONE_SIDE_ONLY", "Each line must contain exactly one positive side");
    }
  }
  return freezeEntry({ ...input, status: "draft" });
}

export function assertBalanced(entry: JournalEntry): void {
  const totals = new Map<string, { debit: bigint; credit: bigint }>();
  for (const line of entry.lines) {
    const key = line.currency as string;
    const total = totals.get(key) ?? { debit: 0n, credit: 0n };
    total.debit += line.debitMinor;
    total.credit += line.creditMinor;
    totals.set(key, total);
  }
  for (const total of totals.values()) {
    if (total.debit !== total.credit) {
      throw new AccountingRuleError("ENTRY_UNBALANCED", "Debits and credits must balance per currency");
    }
  }
}

export function postEntry(entry: JournalEntry, period: PeriodStatus, postedAt: string): JournalEntry {
  if (entry.status !== "draft") {
    throw new AccountingRuleError("ENTRY_NOT_DRAFT", "Only draft entries may be posted");
  }
  if (period !== "open") {
    throw new AccountingRuleError("PERIOD_CLOSED", "Posting into a closed period is prohibited");
  }
  assertBalanced(entry);
  return freezeEntry({ ...entry, status: "posted", postedAt });
}

export function reverseEntry(
  original: JournalEntry,
  reversalId: string,
  periodId: string,
  occurredOn: string
): JournalEntry {
  if (original.status !== "posted") {
    throw new AccountingRuleError("ENTRY_NOT_POSTED", "Only posted entries may be reversed");
  }
  return createDraft({
    id: reversalId,
    tenantId: original.tenantId,
    periodId,
    occurredOn,
    description: `Reversal: ${original.description}`,
    reversalOfId: original.id,
    lines: original.lines.map((line) => ({
      ...line,
      debitMinor: line.creditMinor,
      creditMinor: line.debitMinor
    }))
  });
}

export function parseMinorUnits(value: string, scale = 2): bigint {
  if (!/^-?\d+(?:\.\d+)?$/.test(value)) {
    throw new AccountingRuleError("INVALID_MONEY", "Money must be a decimal string");
  }
  const negative = value.startsWith("-");
  const unsigned = negative ? value.slice(1) : value;
  const [whole = "0", fraction = ""] = unsigned.split(".");
  if (fraction.length > scale) {
    throw new AccountingRuleError("MONEY_SCALE_EXCEEDED", "Money exceeds the configured scale");
  }
  const result = BigInt(whole) * (10n ** BigInt(scale)) + BigInt(fraction.padEnd(scale, "0") || "0");
  return negative ? -result : result;
}

export * from "./audit.js";
