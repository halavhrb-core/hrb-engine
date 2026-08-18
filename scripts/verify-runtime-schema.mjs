#!/usr/bin/env node
import pg from "pg";

const { Client } = pg;

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("SCHEMA_CONTRACT=BLOCKED DATABASE_URL_MISSING");
  process.exit(2);
}

const REQUIRED_COLUMNS = {
  shipments: [
    "tenant_id",
    "trackingnumber",
    "origin_city",
    "origin_address",
    "origin_lat",
    "origin_lng",
    "destination_city",
    "destination_address",
    "destination_lat",
    "destination_lng",
    "cargo_description",
    "pieces_count",
    "price",
  ],
  customers: ["tenant_id"],
  legal_data_admissions: [
    "tenant_id",
    "status",
    "privacy_notice_version",
    "dpa_version",
    "retention_policy_version",
    "incident_response_version",
    "isolation_revision",
    "data_residency_reviewed",
  ],
  consent_events: ["tenant_id", "user_id", "purpose", "policy_version", "status", "created_at"],
  api_keys: [
    "tenant_id",
    "name",
    "key_hash",
    "key_prefix",
    "key_hint",
    "scopes",
    "is_active",
    "provider",
    "environment",
    "rate_limit",
    "encrypted_key",
    "rotation_count",
  ],
};

const client = new Client({ connectionString: DATABASE_URL });

try {
  await client.connect();
  const failures = [];

  for (const [table, requiredColumns] of Object.entries(REQUIRED_COLUMNS)) {
    const result = await client.query(
      `SELECT column_name
         FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = $1`,
      [table],
    );
    const present = new Set(result.rows.map((row) => String(row.column_name)));
    if (present.size === 0) {
      failures.push(`${table}:TABLE_MISSING`);
      continue;
    }
    for (const column of requiredColumns) {
      if (!present.has(column)) failures.push(`${table}.${column}:COLUMN_MISSING`);
    }
  }

  if (failures.length > 0) {
    console.error(`SCHEMA_CONTRACT=FAIL COUNT=${failures.length}`);
    for (const failure of failures) console.error(failure);
    process.exitCode = 1;
  } else {
    console.log("SCHEMA_CONTRACT=PASS");
    console.log(`CHECKED_TABLES=${Object.keys(REQUIRED_COLUMNS).length}`);
    console.log(`CHECKED_COLUMNS=${Object.values(REQUIRED_COLUMNS).reduce((n, cols) => n + cols.length, 0)}`);
  }
} catch (error) {
  console.error(`SCHEMA_CONTRACT=FAIL DB_ERROR=${error instanceof Error ? error.message.replace(/\s+/g, " ").slice(0, 240) : "UNKNOWN"}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => undefined);
}
