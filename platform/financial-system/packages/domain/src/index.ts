export type CurrencyCode = string & { readonly __currencyCode: unique symbol };

export interface Money {
  readonly amount: string;
  readonly currency: CurrencyCode;
}

export interface DomainEvent {
  readonly id: string;
  readonly tenantId: string;
  readonly legalEntityId: string;
  readonly occurredAt: string;
  readonly type: string;
}

export type JournalStatus =
  | "draft"
  | "submitted"
  | "approved"
  | "posted"
  | "rejected"
  | "reversed";
export type PeriodStatus = "open" | "closed";
export type AccountKind = "asset" | "liability" | "equity" | "revenue" | "expense";
export type NormalBalance = "debit" | "credit";

export interface AccountDefinition {
  readonly id: string;
  readonly tenantId: string;
  readonly legalEntityId: string;
  readonly code: string;
  readonly name: string;
  readonly kind: AccountKind;
  readonly isContra: boolean;
  readonly normalBalance: NormalBalance;
  readonly postingAllowed: boolean;
  readonly parentAccountId?: string;
}

export type JournalSource =
  | {
      readonly kind: "document";
      readonly evidenceId: string;
    }
  | {
      readonly kind: "manual" | "adjustment";
      readonly reason: string;
    };

export interface JournalLine {
  readonly accountId: string;
  readonly legalEntityId: string;
  readonly branchId?: string;
  readonly debitMinor: bigint;
  readonly creditMinor: bigint;
  readonly currency: CurrencyCode;
  readonly costCenterId?: string;
}

export interface JournalEntry {
  readonly id: string;
  readonly tenantId: string;
  readonly legalEntityId: string;
  readonly branchId?: string;
  readonly periodId: string;
  readonly initiatorId: string;
  readonly occurredOn: string;
  readonly recordedAt: string;
  readonly description: string;
  readonly source: JournalSource;
  readonly status: JournalStatus;
  readonly lines: readonly JournalLine[];
  readonly correlationId?: string;
  readonly submittedAt?: string;
  readonly approvedAt?: string;
  readonly approvedBy?: string;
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
  return Object.freeze({
    ...entry,
    source: Object.freeze({ ...entry.source }),
    lines: Object.freeze(lines)
  });
}

type DraftInput = Omit<
  JournalEntry,
  "status" | "submittedAt" | "approvedAt" | "approvedBy" | "postedAt"
>;

function requireValue(value: string, code: string, message: string): void {
  if (value.trim().length === 0) {
    throw new AccountingRuleError(code, message);
  }
}

export function expectedNormalBalance(
  kind: AccountKind,
  isContra = false
): NormalBalance {
  const standard = kind === "asset" || kind === "expense" ? "debit" : "credit";
  if (!isContra) return standard;
  return standard === "debit" ? "credit" : "debit";
}

export function assertAccountDefinition(account: AccountDefinition): void {
  requireValue(account.tenantId, "ACCOUNT_TENANT_REQUIRED", "Account tenant is required");
  requireValue(
    account.legalEntityId,
    "ACCOUNT_ENTITY_REQUIRED",
    "Account legal entity is required"
  );
  requireValue(account.code, "ACCOUNT_CODE_REQUIRED", "Account code is required");
  requireValue(account.name, "ACCOUNT_NAME_REQUIRED", "Account name is required");
  if (account.normalBalance !== expectedNormalBalance(account.kind, account.isContra)) {
    throw new AccountingRuleError(
      "ACCOUNT_NORMAL_BALANCE_INVALID",
      "Account normal balance must match its account kind"
    );
  }
  if (account.parentAccountId === account.id) {
    throw new AccountingRuleError(
      "ACCOUNT_SELF_PARENT",
      "An account cannot be its own parent"
    );
  }
}

export function createDraft(input: DraftInput): JournalEntry {
  requireValue(input.tenantId, "ENTRY_TENANT_REQUIRED", "Journal tenant is required");
  requireValue(
    input.legalEntityId,
    "ENTRY_ENTITY_REQUIRED",
    "Journal legal entity is required"
  );
  requireValue(input.initiatorId, "ENTRY_INITIATOR_REQUIRED", "Journal initiator is required");
  requireValue(input.periodId, "ENTRY_PERIOD_REQUIRED", "Journal period is required");
  requireValue(input.description, "ENTRY_DESCRIPTION_REQUIRED", "Journal description is required");
  if (input.source.kind === "document") {
    requireValue(
      input.source.evidenceId,
      "ENTRY_EVIDENCE_REQUIRED",
      "A document-sourced journal requires evidence"
    );
  } else {
    requireValue(
      input.source.reason,
      "ENTRY_REASON_REQUIRED",
      "A manual or adjustment journal requires a documented reason"
    );
  }
  if (input.lines.length < 2) {
    throw new AccountingRuleError("ENTRY_MINIMUM_LINES", "A journal entry requires at least two lines");
  }
  for (const line of input.lines) {
    if (line.legalEntityId !== input.legalEntityId) {
      throw new AccountingRuleError(
        "ENTRY_ENTITY_MISMATCH",
        "A journal entry cannot contain lines from another legal entity"
      );
    }
    if ((line.branchId ?? "") !== (input.branchId ?? "")) {
      throw new AccountingRuleError(
        "ENTRY_BRANCH_MISMATCH",
        "A branch journal cannot contain lines from another branch"
      );
    }
    const oneSideOnly = (line.debitMinor > 0n) !== (line.creditMinor > 0n);
    if (!oneSideOnly) {
      throw new AccountingRuleError("LINE_ONE_SIDE_ONLY", "Each line must contain exactly one positive side");
    }
    if (!/^[A-Z]{3}$/.test(line.currency as string)) {
      throw new AccountingRuleError(
        "CURRENCY_CODE_INVALID",
        "Currency must be an uppercase three-letter code"
      );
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

export function submitEntry(entry: JournalEntry, submittedAt: string): JournalEntry {
  if (entry.status !== "draft") {
    throw new AccountingRuleError("ENTRY_NOT_DRAFT", "Only draft entries may be submitted");
  }
  assertBalanced(entry);
  return freezeEntry({ ...entry, status: "submitted", submittedAt });
}

export function approveEntry(
  entry: JournalEntry,
  approverId: string,
  approvedAt: string
): JournalEntry {
  if (entry.status !== "submitted") {
    throw new AccountingRuleError(
      "ENTRY_NOT_SUBMITTED",
      "Only submitted entries may be approved"
    );
  }
  if (entry.initiatorId === approverId) {
    throw new AccountingRuleError(
      "SELF_APPROVAL_PROHIBITED",
      "The journal initiator cannot approve the same entry"
    );
  }
  requireValue(approverId, "ENTRY_APPROVER_REQUIRED", "Journal approver is required");
  return freezeEntry({ ...entry, status: "approved", approvedAt, approvedBy: approverId });
}

export function postEntry(entry: JournalEntry, period: PeriodStatus, postedAt: string): JournalEntry {
  if (entry.status !== "approved") {
    throw new AccountingRuleError("ENTRY_NOT_APPROVED", "Only approved entries may be posted");
  }
  if (period !== "open") {
    throw new AccountingRuleError("PERIOD_CLOSED", "Posting into a closed period is prohibited");
  }
  assertBalanced(entry);
  return freezeEntry({ ...entry, status: "posted", postedAt });
}

export interface ReversalRequest {
  readonly id: string;
  readonly periodId: string;
  readonly initiatorId: string;
  readonly occurredOn: string;
  readonly recordedAt: string;
  readonly reason: string;
}

export function reverseEntry(
  original: JournalEntry,
  request: ReversalRequest
): JournalEntry {
  if (original.status !== "posted") {
    throw new AccountingRuleError("ENTRY_NOT_POSTED", "Only posted entries may be reversed");
  }
  return createDraft({
    id: request.id,
    tenantId: original.tenantId,
    legalEntityId: original.legalEntityId,
    ...(original.branchId ? { branchId: original.branchId } : {}),
    periodId: request.periodId,
    initiatorId: request.initiatorId,
    occurredOn: request.occurredOn,
    recordedAt: request.recordedAt,
    description: `Reversal: ${original.description}`,
    source: { kind: "adjustment", reason: request.reason },
    ...(original.correlationId ? { correlationId: original.correlationId } : {}),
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
