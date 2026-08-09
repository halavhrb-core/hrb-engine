import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import type {
  AccountRecord,
  FinancialContext,
  GeneralLedgerRow,
  JournalCommandResponse,
  JournalDraftCommand,
  TrialBalanceRow
} from "@hrb/contracts";
import {
  AccountingRuleError,
  createDraft,
  type CurrencyCode,
  type JournalEntry
} from "@hrb/domain";
import { createDatabasePool, type RuntimeConfig } from "@hrb/runtime";

export type JournalLifecycleAction = "submit" | "approve" | "reject" | "post";

export interface IdempotencyRequest {
  readonly key: string;
  readonly requestHash: string;
}

export interface ReportRange {
  readonly from: string;
  readonly to: string;
}

export interface GeneralLedgerQuery extends ReportRange {
  readonly accountId: string;
  readonly limit: number;
}

export interface AccountingStore {
  listAccounts(context: FinancialContext): Promise<readonly AccountRecord[]>;
  trialBalance(
    context: FinancialContext,
    range: ReportRange
  ): Promise<readonly TrialBalanceRow[]>;
  generalLedger(
    context: FinancialContext,
    query: GeneralLedgerQuery
  ): Promise<readonly GeneralLedgerRow[]>;
  createJournalDraft(
    context: FinancialContext,
    command: JournalDraftCommand,
    idempotency: IdempotencyRequest
  ): Promise<JournalCommandResponse>;
  transitionJournal(
    context: FinancialContext,
    entryId: string,
    action: JournalLifecycleAction,
    reason: string | undefined,
    idempotency: IdempotencyRequest
  ): Promise<JournalCommandResponse>;
  close(): Promise<void>;
}

export type AccountingStoreErrorCode =
  | "ACCOUNTING_DATABASE_UNAVAILABLE"
  | "ACCOUNTING_CONTEXT_DENIED"
  | "ACCOUNTING_IDEMPOTENCY_CONFLICT"
  | "ACCOUNTING_COMMAND_REJECTED"
  | "JOURNAL_NOT_FOUND_OR_NOT_PERMITTED";

export class AccountingStoreError extends Error {
  constructor(
    readonly code: AccountingStoreErrorCode,
    readonly statusCode: 403 | 404 | 409 | 503
  ) {
    super(code);
    this.name = "AccountingStoreError";
  }
}

interface StoredCommandResponse {
  readonly id: string;
  readonly status: JournalCommandResponse["status"];
  readonly recordedAt?: string;
  readonly correlationId: string;
  readonly replayed: false;
}

interface ReceiptRow {
  readonly request_hash: string;
  readonly command_type: string;
  readonly response_body: StoredCommandResponse;
}

interface StatusRow {
  readonly status: JournalCommandResponse["status"];
}

interface ContextResult {
  readonly allowed: boolean;
}

type AccountingRole =
  | "accountant"
  | "approver"
  | "auditor"
  | "branch_manager"
  | "finance_manager";

const reportingRoles: readonly AccountingRole[] = Object.freeze([
  "accountant",
  "approver",
  "auditor",
  "branch_manager",
  "finance_manager"
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function mapDatabaseError(error: unknown): AccountingStoreError {
  if (error instanceof AccountingStoreError) return error;
  if (isRecord(error) && typeof error["code"] === "string") {
    const code = error["code"];
    if (code === "42501") {
      return new AccountingStoreError("ACCOUNTING_CONTEXT_DENIED", 403);
    }
    if (
      code === "23503"
      || code === "23505"
      || code === "23514"
      || code === "P0001"
    ) {
      return new AccountingStoreError("ACCOUNTING_COMMAND_REJECTED", 409);
    }
  }
  return new AccountingStoreError("ACCOUNTING_DATABASE_UNAVAILABLE", 503);
}

async function rollback(client: PoolClient): Promise<void> {
  try {
    await client.query("ROLLBACK");
  } catch {
    // The original closed error is returned; rollback details are never exposed.
  }
}

export class PostgresAccountingStore implements AccountingStore {
  constructor(private readonly pool: Pool) {}

  private async assertRole(
    client: PoolClient,
    context: FinancialContext,
    role: AccountingRole
  ): Promise<void> {
    await this.assertAnyRole(client, context, [role]);
  }

  private async assertAnyRole(
    client: PoolClient,
    context: FinancialContext,
    roles: readonly AccountingRole[]
  ): Promise<void> {
    const result = await client.query<ContextResult>(
      `SELECT EXISTS (
         SELECT 1
         FROM unnest($2::text[]) AS requested(role_name)
         WHERE app.actor_has_role_scope(
           $1::uuid, requested.role_name, $3::uuid, $4::uuid, $5::uuid
         )
       ) AS allowed`,
      [
        context.actorId,
        roles,
        context.tenantId,
        context.legalEntityId,
        context.branchId ?? null
      ]
    );
    if (result.rows[0]?.allowed !== true) {
      throw new AccountingStoreError("ACCOUNTING_CONTEXT_DENIED", 403);
    }
  }

  private async withContext<T>(
    context: FinancialContext,
    operation: (client: PoolClient) => Promise<T>
  ): Promise<T> {
    let client: PoolClient;
    try {
      client = await this.pool.connect();
    } catch {
      throw new AccountingStoreError("ACCOUNTING_DATABASE_UNAVAILABLE", 503);
    }
    try {
      await client.query("BEGIN");
      await client.query(
        `SELECT
           set_config('app.tenant_id', $1, true),
           set_config('app.legal_entity_id', $2, true),
           set_config('app.branch_id', $3, true),
           set_config('app.actor_id', $4, true)`,
        [
          context.tenantId,
          context.legalEntityId,
          context.branchId ?? "",
          context.actorId
        ]
      );
      const scope = await client.query<ContextResult>(
        "SELECT app.has_branch_scope($1::uuid, $2::uuid, $3::uuid) AS allowed",
        [context.tenantId, context.legalEntityId, context.branchId ?? null]
      );
      if (scope.rows[0]?.allowed !== true) {
        throw new AccountingStoreError("ACCOUNTING_CONTEXT_DENIED", 403);
      }
      const result = await operation(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await rollback(client);
      throw mapDatabaseError(error);
    } finally {
      client.release();
    }
  }

  private async idempotent(
    client: PoolClient,
    context: FinancialContext,
    commandType: string,
    idempotency: IdempotencyRequest,
    operation: () => Promise<StoredCommandResponse>
  ): Promise<JournalCommandResponse> {
    const lockKey = [
      context.tenantId,
      context.legalEntityId,
      context.actorId,
      idempotency.key
    ].join(":");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
      [lockKey]
    );
    const existing = await client.query<ReceiptRow>(
      `SELECT request_hash, command_type, response_body
       FROM accounting_command_receipts
       WHERE tenant_id = $1::uuid
         AND legal_entity_id = $2::uuid
         AND actor_id = $3::uuid
         AND idempotency_key = $4`,
      [
        context.tenantId,
        context.legalEntityId,
        context.actorId,
        idempotency.key
      ]
    );
    const receipt = existing.rows[0];
    if (receipt !== undefined) {
      if (
        receipt.request_hash !== idempotency.requestHash
        || receipt.command_type !== commandType
      ) {
        throw new AccountingStoreError("ACCOUNTING_IDEMPOTENCY_CONFLICT", 409);
      }
      return { ...receipt.response_body, replayed: true };
    }

    const response = await operation();
    await client.query(
      `INSERT INTO accounting_command_receipts (
         tenant_id, legal_entity_id, branch_id, idempotency_key,
         request_hash, command_type, actor_id, resource_id,
         response_status, response_body
       ) VALUES (
         $1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7::uuid, $8::uuid, $9,
         $10::jsonb
       )`,
      [
        context.tenantId,
        context.legalEntityId,
        context.branchId ?? null,
        idempotency.key,
        idempotency.requestHash,
        commandType,
        context.actorId,
        response.id,
        response.status === "draft" ? 201 : 200,
        JSON.stringify(response)
      ]
    );
    return response;
  }

  async listAccounts(context: FinancialContext): Promise<readonly AccountRecord[]> {
    return this.withContext(context, async (client) => {
      await this.assertAnyRole(client, context, reportingRoles);
      const result = await client.query<{
        id: string;
        code: string;
        name: string;
        kind: AccountRecord["kind"];
        normal_balance: AccountRecord["normalBalance"];
        is_contra: boolean;
        posting_allowed: boolean;
        active: boolean;
        parent_account_id: string | null;
      }>(
        `SELECT id, code, name, kind, normal_balance, is_contra,
                posting_allowed, active, parent_account_id
         FROM accounts
         WHERE tenant_id = $1::uuid AND legal_entity_id = $2::uuid
         ORDER BY code, id
         LIMIT 2000`,
        [context.tenantId, context.legalEntityId]
      );
      return result.rows.map((row) => ({
        id: row.id,
        code: row.code,
        name: row.name,
        kind: row.kind,
        normalBalance: row.normal_balance,
        isContra: row.is_contra,
        postingAllowed: row.posting_allowed,
        active: row.active,
        ...(row.parent_account_id ? { parentAccountId: row.parent_account_id } : {})
      }));
    });
  }

  async trialBalance(
    context: FinancialContext,
    range: ReportRange
  ): Promise<readonly TrialBalanceRow[]> {
    return this.withContext(context, async (client) => {
      await this.assertAnyRole(client, context, reportingRoles);
      const result = await client.query<{
        account_id: string;
        account_code: string;
        account_name: string;
        currency: string;
        debit_minor: string;
        credit_minor: string;
        balance_minor: string;
      }>(
        `SELECT
           account.id AS account_id,
           account.code AS account_code,
           account.name AS account_name,
           line.currency,
           sum(line.debit_minor)::text AS debit_minor,
           sum(line.credit_minor)::text AS credit_minor,
           CASE account.normal_balance
             WHEN 'debit' THEN (sum(line.debit_minor) - sum(line.credit_minor))::text
             ELSE (sum(line.credit_minor) - sum(line.debit_minor))::text
           END AS balance_minor
         FROM journal_lines line
         JOIN journal_entries entry
           ON entry.tenant_id = line.tenant_id
          AND entry.legal_entity_id = line.legal_entity_id
          AND entry.id = line.entry_id
         JOIN accounts account
           ON account.tenant_id = line.tenant_id
          AND account.legal_entity_id = line.legal_entity_id
          AND account.id = line.account_id
         WHERE entry.tenant_id = $1::uuid
           AND entry.legal_entity_id = $2::uuid
           AND ($3::uuid IS NULL OR entry.branch_id = $3::uuid)
           AND entry.occurred_on BETWEEN $4::date AND $5::date
           AND entry.status IN ('posted', 'reversed')
         GROUP BY account.id, account.code, account.name,
                  account.normal_balance, line.currency
         ORDER BY account.code, line.currency`,
        [
          context.tenantId,
          context.legalEntityId,
          context.branchId ?? null,
          range.from,
          range.to
        ]
      );
      return result.rows.map((row) => ({
        accountId: row.account_id,
        accountCode: row.account_code,
        accountName: row.account_name,
        currency: row.currency,
        debitMinor: row.debit_minor,
        creditMinor: row.credit_minor,
        balanceMinor: row.balance_minor
      }));
    });
  }

  async generalLedger(
    context: FinancialContext,
    query: GeneralLedgerQuery
  ): Promise<readonly GeneralLedgerRow[]> {
    return this.withContext(context, async (client) => {
      await this.assertAnyRole(client, context, reportingRoles);
      const result = await client.query<{
        entry_id: string;
        occurred_on: string;
        recorded_at: string;
        description: string;
        status: "posted" | "reversed";
        currency: string;
        debit_minor: string;
        credit_minor: string;
        running_balance_minor: string;
      }>(
        `WITH opening AS (
           SELECT
             line.currency,
             sum(
               CASE account.normal_balance
                 WHEN 'debit' THEN line.debit_minor - line.credit_minor
                 ELSE line.credit_minor - line.debit_minor
               END
             ) AS opening_balance_minor
           FROM journal_lines line
           JOIN journal_entries entry
             ON entry.tenant_id = line.tenant_id
            AND entry.legal_entity_id = line.legal_entity_id
            AND entry.id = line.entry_id
           JOIN accounts account
             ON account.tenant_id = line.tenant_id
            AND account.legal_entity_id = line.legal_entity_id
            AND account.id = line.account_id
           WHERE entry.tenant_id = $1::uuid
             AND entry.legal_entity_id = $2::uuid
             AND ($3::uuid IS NULL OR entry.branch_id = $3::uuid)
             AND line.account_id = $4::uuid
             AND entry.occurred_on < $5::date
             AND entry.status IN ('posted', 'reversed')
           GROUP BY line.currency
         ), period_lines AS (
           SELECT
             entry.id AS entry_id,
             entry.occurred_on,
             entry.recorded_at,
             entry.description,
             entry.status,
             line.id AS line_id,
             line.currency,
             line.debit_minor,
             line.credit_minor,
             sum(
               CASE account.normal_balance
                 WHEN 'debit' THEN line.debit_minor - line.credit_minor
                 ELSE line.credit_minor - line.debit_minor
               END
             ) OVER (
               PARTITION BY line.account_id, line.currency
               ORDER BY entry.occurred_on, entry.recorded_at, entry.id, line.id
               ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
             ) AS period_balance_minor
           FROM journal_lines line
           JOIN journal_entries entry
             ON entry.tenant_id = line.tenant_id
            AND entry.legal_entity_id = line.legal_entity_id
            AND entry.id = line.entry_id
           JOIN accounts account
             ON account.tenant_id = line.tenant_id
            AND account.legal_entity_id = line.legal_entity_id
            AND account.id = line.account_id
           WHERE entry.tenant_id = $1::uuid
             AND entry.legal_entity_id = $2::uuid
             AND ($3::uuid IS NULL OR entry.branch_id = $3::uuid)
             AND line.account_id = $4::uuid
             AND entry.occurred_on BETWEEN $5::date AND $6::date
             AND entry.status IN ('posted', 'reversed')
         )
         SELECT
           period_lines.entry_id,
           period_lines.occurred_on::text,
           period_lines.recorded_at::text,
           period_lines.description,
           period_lines.status,
           period_lines.currency,
           period_lines.debit_minor::text,
           period_lines.credit_minor::text,
           (
             COALESCE(opening.opening_balance_minor, 0)
             + period_lines.period_balance_minor
           )::text AS running_balance_minor
         FROM period_lines
         LEFT JOIN opening ON opening.currency = period_lines.currency
         ORDER BY period_lines.occurred_on, period_lines.recorded_at,
                  period_lines.entry_id, period_lines.line_id
         LIMIT $7`,
        [
          context.tenantId,
          context.legalEntityId,
          context.branchId ?? null,
          query.accountId,
          query.from,
          query.to,
          query.limit
        ]
      );
      return result.rows.map((row) => ({
        entryId: row.entry_id,
        occurredOn: row.occurred_on,
        recordedAt: row.recorded_at,
        description: row.description,
        status: row.status,
        currency: row.currency,
        debitMinor: row.debit_minor,
        creditMinor: row.credit_minor,
        runningBalanceMinor: row.running_balance_minor
      }));
    });
  }

  async createJournalDraft(
    context: FinancialContext,
    command: JournalDraftCommand,
    idempotency: IdempotencyRequest
  ): Promise<JournalCommandResponse> {
    const entryId = randomUUID();
    const recordedAt = new Date().toISOString();
    let entry: JournalEntry;
    try {
      entry = createDraft({
        id: entryId,
        tenantId: context.tenantId,
        legalEntityId: context.legalEntityId,
        ...(context.branchId ? { branchId: context.branchId } : {}),
        periodId: command.periodId,
        initiatorId: context.actorId,
        occurredOn: command.occurredOn,
        recordedAt,
        description: command.description,
        source: command.source.kind === "document"
          ? { kind: "document", evidenceId: command.source.evidenceId }
          : { kind: command.source.kind, reason: command.source.reason },
        correlationId: context.correlationId,
        lines: command.lines.map((line) => ({
          accountId: line.accountId,
          legalEntityId: context.legalEntityId,
          ...(context.branchId ? { branchId: context.branchId } : {}),
          debitMinor: BigInt(line.debitMinor),
          creditMinor: BigInt(line.creditMinor),
          currency: line.currency as CurrencyCode,
          ...(line.costCenterId ? { costCenterId: line.costCenterId } : {})
        }))
      });
    } catch (error) {
      if (error instanceof AccountingRuleError) {
        throw new AccountingStoreError("ACCOUNTING_COMMAND_REJECTED", 409);
      }
      throw error;
    }

    return this.withContext(context, async (client) => {
      await this.assertRole(client, context, "accountant");
      return this.idempotent(
        client,
        context,
        "journal.create",
        idempotency,
        async () => {
          await this.insertDraft(client, context, command, entry);
          const response: StoredCommandResponse = {
            id: entry.id,
            status: "draft",
            recordedAt,
            correlationId: context.correlationId,
            replayed: false
          };
          return response;
        }
      );
    });
  }

  private async insertDraft(
    client: PoolClient,
    context: FinancialContext,
    command: JournalDraftCommand,
    entry: JournalEntry
  ): Promise<void> {
    await client.query(
      `INSERT INTO journal_entries (
         id, tenant_id, legal_entity_id, branch_id, period_id, status,
         occurred_on, description, initiator_id, recorded_at, source_type,
         source_reference, source_reason, correlation_id
       ) VALUES (
         $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, 'draft',
         $6::date, $7, $8::uuid, $9::timestamptz, $10, $11, $12, $13::uuid
       )`,
      [
        entry.id,
        context.tenantId,
        context.legalEntityId,
        context.branchId ?? null,
        entry.periodId,
        entry.occurredOn,
        entry.description,
        context.actorId,
        entry.recordedAt,
        command.source.kind,
        command.source.kind === "document" ? command.source.sourceReference : null,
        command.source.kind === "document" ? null : command.source.reason,
        context.correlationId
      ]
    );
    for (const line of entry.lines) {
      await client.query(
        `INSERT INTO journal_lines (
           tenant_id, legal_entity_id, branch_id, entry_id, account_id,
           currency, debit_minor, credit_minor, cost_center_id
         ) VALUES (
           $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid,
           $6, $7::bigint, $8::bigint, $9::uuid
         )`,
        [
          context.tenantId,
          context.legalEntityId,
          context.branchId ?? null,
          entry.id,
          line.accountId,
          line.currency,
          line.debitMinor.toString(),
          line.creditMinor.toString(),
          line.costCenterId ?? null
        ]
      );
    }
    if (command.source.kind === "document") {
      await client.query(
        `INSERT INTO journal_evidence_links (
           tenant_id, legal_entity_id, branch_id, entry_id, evidence_id,
           relationship
         ) VALUES (
           $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, 'source'
         )`,
        [
          context.tenantId,
          context.legalEntityId,
          context.branchId ?? null,
          entry.id,
          command.source.evidenceId
        ]
      );
    }
    await this.audit(client, context, "journal.create", entry.id, {
      request_id: context.requestId,
      source_type: command.source.kind,
      line_count: entry.lines.length
    });
  }

  async transitionJournal(
    context: FinancialContext,
    entryId: string,
    action: JournalLifecycleAction,
    reason: string | undefined,
    idempotency: IdempotencyRequest
  ): Promise<JournalCommandResponse> {
    return this.withContext(context, async (client) => {
      const role: AccountingRole = action === "submit"
        ? "accountant"
        : action === "post"
          ? "finance_manager"
          : "approver";
      await this.assertRole(client, context, role);
      return this.idempotent(
        client,
        context,
        `journal.${action}`,
        idempotency,
        async () => {
          const existing = await client.query<StatusRow>(
            `SELECT status
             FROM journal_entries
             WHERE tenant_id = $1::uuid
               AND legal_entity_id = $2::uuid
               AND branch_id IS NOT DISTINCT FROM $3::uuid
               AND id = $4::uuid
             FOR UPDATE`,
            [
              context.tenantId,
              context.legalEntityId,
              context.branchId ?? null,
              entryId
            ]
          );
          if (existing.rows[0] === undefined) {
            throw new AccountingStoreError(
              "JOURNAL_NOT_FOUND_OR_NOT_PERMITTED",
              404
            );
          }
          if (action !== "post") {
            await client.query(
              `INSERT INTO approval_actions (
                 tenant_id, legal_entity_id, branch_id, entry_id, actor_id,
                 action, reason
               ) VALUES (
                 $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6, $7
               )`,
              [
                context.tenantId,
                context.legalEntityId,
                context.branchId ?? null,
                entryId,
                context.actorId,
                action,
                reason ?? null
              ]
            );
          }
          const targetStatus = action === "submit"
            ? "submitted"
            : action === "approve"
              ? "approved"
              : action === "reject"
                ? "rejected"
                : "posted";
          const result = await client.query<StatusRow>(
            `UPDATE journal_entries
             SET status = $1,
                 posted_at = CASE WHEN $1 = 'posted' THEN clock_timestamp() ELSE posted_at END
             WHERE tenant_id = $2::uuid
               AND legal_entity_id = $3::uuid
               AND branch_id IS NOT DISTINCT FROM $4::uuid
               AND id = $5::uuid
             RETURNING status`,
            [
              targetStatus,
              context.tenantId,
              context.legalEntityId,
              context.branchId ?? null,
              entryId
            ]
          );
          const status = result.rows[0]?.status;
          if (status === undefined) {
            throw new AccountingStoreError(
              "JOURNAL_NOT_FOUND_OR_NOT_PERMITTED",
              404
            );
          }
          await this.audit(client, context, `journal.${action}`, entryId, {
            request_id: context.requestId,
            ...(reason ? { reason } : {})
          });
          return {
            id: entryId,
            status,
            correlationId: context.correlationId,
            replayed: false
          };
        }
      );
    });
  }

  private async audit(
    client: PoolClient,
    context: FinancialContext,
    action: string,
    resourceId: string,
    details: Readonly<Record<string, unknown>>
  ): Promise<void> {
    await client.query(
      `INSERT INTO audit_log (
         id, tenant_id, legal_entity_id, branch_id, actor_id, action,
         resource_type, resource_id, occurred_at, details
       ) VALUES (
         $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6,
         'journal_entry', $7::uuid, clock_timestamp(), $8::jsonb
       )`,
      [
        randomUUID(),
        context.tenantId,
        context.legalEntityId,
        context.branchId ?? null,
        context.actorId,
        action,
        resourceId,
        JSON.stringify(details)
      ]
    );
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

class UnavailableAccountingStore implements AccountingStore {
  private unavailable(): never {
    throw new AccountingStoreError("ACCOUNTING_DATABASE_UNAVAILABLE", 503);
  }

  async listAccounts(): Promise<readonly AccountRecord[]> { return this.unavailable(); }
  async trialBalance(): Promise<readonly TrialBalanceRow[]> { return this.unavailable(); }
  async generalLedger(): Promise<readonly GeneralLedgerRow[]> { return this.unavailable(); }
  async createJournalDraft(): Promise<JournalCommandResponse> { return this.unavailable(); }
  async transitionJournal(): Promise<JournalCommandResponse> { return this.unavailable(); }
  async close(): Promise<void> {}
}

export function createAccountingStore(config: RuntimeConfig): AccountingStore {
  try {
    const pool = createDatabasePool(config, "hrb-financial-accounting-api");
    return pool === undefined
      ? new UnavailableAccountingStore()
      : new PostgresAccountingStore(pool);
  } catch {
    return new UnavailableAccountingStore();
  }
}
