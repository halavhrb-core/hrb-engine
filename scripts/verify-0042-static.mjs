import { readFileSync } from "node:fs";

const sql = readFileSync(new URL("../drizzle/0042_flexible_data_onboarding.sql", import.meta.url), "utf8");
const required = [
  "BEGIN;",
  "COMMIT;",
  "FOREIGN KEY (tenant_id, pass_id)",
  "FOREIGN KEY (tenant_id, manifest_id)",
  "ON DELETE RESTRICT",
  "token_hash char(64) NOT NULL UNIQUE",
  "manifest_hash char(64) NOT NULL",
  "migration_chunk_unique_hash_uq",
  "flexible_onboarding_run_tenant_idempotency_uq",
];
const absent = required.filter((token) => !sql.includes(token));
if (absent.length) {
  console.error(`0042_static=FAIL missing=${absent.join(",")}`);
  process.exit(1);
}
if (/\bDROP\s+(TABLE|DATABASE|SCHEMA)|\bTRUNCATE\b/i.test(sql)) {
  console.error("0042_static=FAIL destructive_statement");
  process.exit(1);
}
console.log("0042_static=PASS");
