import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../drizzle/0043_owner_smart_read_layer.sql", import.meta.url), "utf8");
const required = [
  "BEGIN;",
  "COMMIT;",
  "FOREIGN KEY (tenant_id, connection_id)",
  "source_mirror_connections_tenant_connection_uq",
  "owner_source_handoffs_tenant_handoff_uq",
  "token_hash char(64) NOT NULL UNIQUE",
  "ON DELETE RESTRICT",
  "requested_domains jsonb NOT NULL",
  "owner_source_handoff_events",
];
const missing = required.filter((token) => !migration.includes(token));
if (missing.length || /\bDROP\s+(TABLE|DATABASE|SCHEMA)|\bTRUNCATE\b/i.test(migration)) {
  console.error(`0043_static=FAIL ${missing.join(",") || "destructive_statement"}`);
  process.exit(1);
}
console.log("0043_static=PASS");
