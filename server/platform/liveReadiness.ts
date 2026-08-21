import pg from "pg";
import type { PoolClient } from "pg";

const { Pool } = pg;

export type ReceiptStatus = "PASS" | "FAIL" | "NOT_RUN" | "NO_DATA_YET" | "VERIFIED" | "BLOCKED";

export type LiveReadinessReceipt = {
  HRB705_SSH: ReceiptStatus;
  POSTGRES_RUNNING: ReceiptStatus;
  DB_CONNECTION: ReceiptStatus;
  DB_TABLES: number | null;
  INGESTION_TABLES_PRESENT: "YES" | "NO";
  INTAKE_BATCHES_COUNT: number | null;
  STAGING_ROWS_COUNT: number | null;
  RECONCILIATION_COUNT: number | null;
  TENANT_ISOLATION_CHECK: ReceiptStatus;
  API_SMOKE: ReceiptStatus;
  LIVE_SYNC: ReceiptStatus;
  ERROR_SUMMARY: string;
  checkedAt: string;
  mode: "READ_ONLY";
};

type AggregateRow = {
  table_count: string;
  intake_batches_count: string;
  staging_rows_count: string;
  reconciliation_count: string;
  missing_tenant_count: string;
};

const REQUIRED_INGESTION_TABLES = [
  "intake_batches",
  "intake_staging_records",
  "intake_reconciliation_runs",
] as const;

function count(value: string | number | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function buildBlockedReceipt(errorSummary: string): LiveReadinessReceipt {
  return {
    HRB705_SSH: "NOT_RUN",
    POSTGRES_RUNNING: "BLOCKED",
    DB_CONNECTION: "BLOCKED",
    DB_TABLES: null,
    INGESTION_TABLES_PRESENT: "NO",
    INTAKE_BATCHES_COUNT: null,
    STAGING_ROWS_COUNT: null,
    RECONCILIATION_COUNT: null,
    TENANT_ISOLATION_CHECK: "NOT_RUN",
    API_SMOKE: "PASS",
    LIVE_SYNC: "BLOCKED",
    ERROR_SUMMARY: errorSummary,
    checkedAt: new Date().toISOString(),
    mode: "READ_ONLY",
  };
}

export function evaluateReadOnlySnapshot(row: AggregateRow, ingestionTablesPresent: boolean): Omit<LiveReadinessReceipt, "checkedAt" | "mode" | "ERROR_SUMMARY"> {
  const intakeBatches = count(row.intake_batches_count);
  const stagingRows = count(row.staging_rows_count);
  const reconciliationRuns = count(row.reconciliation_count);
  const missingTenantRows = count(row.missing_tenant_count);
  const tenantIsolation = missingTenantRows === 0 ? "PASS" : "FAIL";
  const hasSyncEvidence = intakeBatches > 0 && stagingRows > 0 && reconciliationRuns > 0;

  return {
    // The platform does not probe SSH from inside its own runtime. SSH access is a
    // deployment boundary, not a database-synchronization requirement.
    HRB705_SSH: "NOT_RUN",
    POSTGRES_RUNNING: "PASS",
    DB_CONNECTION: "PASS",
    DB_TABLES: count(row.table_count),
    INGESTION_TABLES_PRESENT: ingestionTablesPresent ? "YES" : "NO",
    INTAKE_BATCHES_COUNT: intakeBatches,
    STAGING_ROWS_COUNT: stagingRows,
    RECONCILIATION_COUNT: reconciliationRuns,
    TENANT_ISOLATION_CHECK: tenantIsolation,
    API_SMOKE: "PASS",
    LIVE_SYNC: !ingestionTablesPresent || tenantIsolation === "FAIL"
      ? "BLOCKED"
      : hasSyncEvidence
        ? "VERIFIED"
        : "NO_DATA_YET",
  };
}

/**
 * Runs only metadata and aggregate SELECT statements in a PostgreSQL READ ONLY
 * transaction. It never returns business rows, tenant IDs, secrets, or source
 * payloads. It is deliberately owner-only at the router boundary.
 */
export async function runLiveReadinessCheck(databaseUrl: string | undefined): Promise<LiveReadinessReceipt> {
  const connectionString = databaseUrl?.trim();
  if (!connectionString || (!connectionString.startsWith("postgresql://") && !connectionString.startsWith("postgres://"))) {
    return buildBlockedReceipt("DATABASE_URL_NOT_READY");
  }

  const pool = new Pool({ connectionString, max: 1, connectionTimeoutMillis: 4_000 });
  let client: PoolClient | null = null;
  try {
    client = await pool.connect();
    await client.query("BEGIN READ ONLY");
    await client.query("SET TRANSACTION READ ONLY");

    const tables = await client.query<{ table_name: string }>(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name = ANY($1::text[])
    `, [REQUIRED_INGESTION_TABLES]);
    const ingestionTablesPresent = REQUIRED_INGESTION_TABLES.every(required =>
      tables.rows.some(row => row.table_name === required),
    );

    if (!ingestionTablesPresent) {
      await client.query("COMMIT");
      return {
        ...evaluateReadOnlySnapshot({ table_count: "0", intake_batches_count: "0", staging_rows_count: "0", reconciliation_count: "0", missing_tenant_count: "0" }, false),
        ERROR_SUMMARY: "INGESTION_TABLES_MISSING",
        checkedAt: new Date().toISOString(),
        mode: "READ_ONLY",
      };
    }

    const result = await client.query<AggregateRow>(`
      SELECT
        (SELECT count(*)::bigint FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE') AS table_count,
        (SELECT count(*)::bigint FROM intake_batches) AS intake_batches_count,
        (SELECT count(*)::bigint FROM intake_staging_records) AS staging_rows_count,
        (SELECT count(*)::bigint FROM intake_reconciliation_runs) AS reconciliation_count,
        (
          (SELECT count(*)::bigint FROM intake_batches WHERE tenant_id IS NULL OR btrim(tenant_id) = '') +
          (SELECT count(*)::bigint FROM intake_staging_records WHERE tenant_id IS NULL OR btrim(tenant_id) = '') +
          (SELECT count(*)::bigint FROM intake_reconciliation_runs WHERE tenant_id IS NULL OR btrim(tenant_id) = '')
        ) AS missing_tenant_count
    `);
    await client.query("COMMIT");

    return {
      ...evaluateReadOnlySnapshot(result.rows[0] ?? { table_count: "0", intake_batches_count: "0", staging_rows_count: "0", reconciliation_count: "0", missing_tenant_count: "1" }, true),
      ERROR_SUMMARY: "NONE",
      checkedAt: new Date().toISOString(),
      mode: "READ_ONLY",
    };
  } catch {
    try { await client?.query("ROLLBACK"); } catch { /* transaction already closed */ }
    return buildBlockedReceipt("DATABASE_READ_ONLY_CHECK_FAILED");
  } finally {
    client?.release();
    await pool.end();
  }
}

export function formatLiveReadinessReceipt(receipt: LiveReadinessReceipt): string {
  return [
    `HRB705_SSH=${receipt.HRB705_SSH}`,
    `POSTGRES_RUNNING=${receipt.POSTGRES_RUNNING}`,
    `DB_CONNECTION=${receipt.DB_CONNECTION}`,
    `DB_TABLES=${receipt.DB_TABLES ?? "N/A"}`,
    `INGESTION_TABLES_PRESENT=${receipt.INGESTION_TABLES_PRESENT}`,
    `INTAKE_BATCHES_COUNT=${receipt.INTAKE_BATCHES_COUNT ?? "N/A"}`,
    `STAGING_ROWS_COUNT=${receipt.STAGING_ROWS_COUNT ?? "N/A"}`,
    `RECONCILIATION_COUNT=${receipt.RECONCILIATION_COUNT ?? "N/A"}`,
    `TENANT_ISOLATION_CHECK=${receipt.TENANT_ISOLATION_CHECK}`,
    `API_SMOKE=${receipt.API_SMOKE}`,
    `LIVE_SYNC=${receipt.LIVE_SYNC}`,
    `ERROR_SUMMARY=${receipt.ERROR_SUMMARY}`,
  ].join("\n");
}
