import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import test from "node:test";

const containerId = process.env.HRB_PG_CONTAINER_ID;
const databaseUser = "postgres";
const sourceDatabase = "hrb_financial_source";
const restoredDatabase = "hrb_financial_restore";
const archivePath = "/tmp/hrb-financial-system.dump";
const migrations = new URL("../../infrastructure/database/migrations/", import.meta.url);

function runInContainer(command, args = [], options = {}) {
  assert.ok(containerId, "HRB_PG_CONTAINER_ID must identify the PostgreSQL service container");
  const dockerArgs = ["exec"];
  if (options.input !== undefined) dockerArgs.push("--interactive");
  dockerArgs.push(containerId, command, ...args);
  const result = spawnSync("docker", dockerArgs, {
    encoding: "utf8",
    input: options.input,
    maxBuffer: 16 * 1024 * 1024
  });
  assert.equal(
    result.status,
    0,
    [command, ...args, result.stdout, result.stderr].filter(Boolean).join("\n")
  );
  return result.stdout.trim();
}

function query(database, sql) {
  return runInContainer("psql", [
    "--no-psqlrc",
    "--set",
    "ON_ERROR_STOP=1",
    "--username",
    databaseUser,
    "--dbname",
    database,
    "--tuples-only",
    "--no-align",
    "--command",
    sql
  ]);
}

function createEmptyDatabase(name) {
  runInContainer("createdb", [
    "--username",
    databaseUser,
    "--template",
    "template0",
    "--encoding",
    "UTF8",
    name
  ]);
}

function canonicalSchema(database) {
  const dump = runInContainer("pg_dump", [
    "--username",
    databaseUser,
    "--dbname",
    database,
    "--schema-only",
    "--no-owner",
    "--no-privileges"
  ]);
  return dump
    .replace(/^-- Dumped from database version .*$/gm, "")
    .replace(/^-- Dumped by pg_dump version .*$/gm, "")
    .replace(/^\\restrict \S+$/gm, "\\restrict TOKEN")
    .replace(/^\\unrestrict \S+$/gm, "\\unrestrict TOKEN")
    .trim();
}

function catalogCounts(database) {
  return query(
    database,
    `SELECT concat_ws('|',
      (SELECT count(*) FROM pg_tables WHERE schemaname = 'public'),
      (SELECT count(*) FROM pg_policies WHERE schemaname = 'public'),
      (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal),
      (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'app'),
      (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relforcerowsecurity)
    );`
  );
}

test("PostgreSQL 15.1 migrations survive a full custom-format backup and restore", async () => {
  const binaryVersion = runInContainer("postgres", ["--version"]);
  assert.match(binaryVersion, /PostgreSQL\) 15\.1(?:\D|$)/);
  assert.match(query("postgres", "SHOW server_version;"), /^15\.1(?:\D|$)/);

  createEmptyDatabase(sourceDatabase);
  const names = (await readdir(migrations)).filter((name) => name.endsWith(".sql")).sort();
  assert.equal(names.length, 6);
  for (const name of names) {
    const sql = await readFile(new URL(name, migrations), "utf8");
    runInContainer(
      "psql",
      [
        "--no-psqlrc",
        "--set",
        "ON_ERROR_STOP=1",
        "--username",
        databaseUser,
        "--dbname",
        sourceDatabase
      ],
      { input: sql }
    );
  }

  assert.equal(catalogCounts(sourceDatabase), "15|14|11|15|14");
  const tableNames = query(
    sourceDatabase,
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;"
  )
    .split("\n")
    .filter(Boolean);
  for (const tableName of tableNames) {
    assert.equal(query(sourceDatabase, `SELECT count(*) FROM public."${tableName}";`), "0");
  }

  const statusConstraint = query(
    sourceDatabase,
    "SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'journal_entries_status_check';"
  );
  assert.match(statusConstraint, /rejected/);
  const reversalConstraint = query(
    sourceDatabase,
    `SELECT pg_get_constraintdef(oid)
     FROM pg_constraint
     WHERE conrelid = 'public.journal_entries'::regclass
       AND contype = 'f'
       AND pg_get_constraintdef(oid) LIKE '%reversal_of_id%';`
  );
  assert.match(reversalConstraint, /FOREIGN KEY \(tenant_id, legal_entity_id, reversal_of_id\)/);
  assert.equal(
    query(
      sourceDatabase,
      "SELECT count(*) FROM pg_trigger WHERE tgname = 'approval_actions_append_only' AND NOT tgisinternal;"
    ),
    "1"
  );

  runInContainer("pg_dump", [
    "--username",
    databaseUser,
    "--dbname",
    sourceDatabase,
    "--format",
    "custom",
    "--no-owner",
    "--no-privileges",
    "--file",
    archivePath
  ]);
  assert.match(runInContainer("pg_restore", ["--list", archivePath]), /TABLE public accounts/);

  createEmptyDatabase(restoredDatabase);
  runInContainer("pg_restore", [
    "--username",
    databaseUser,
    "--dbname",
    restoredDatabase,
    "--exit-on-error",
    "--no-owner",
    "--no-privileges",
    archivePath
  ]);

  assert.equal(catalogCounts(restoredDatabase), catalogCounts(sourceDatabase));
  const sourceSchema = canonicalSchema(sourceDatabase);
  const restoredSchema = canonicalSchema(restoredDatabase);
  assert.equal(restoredSchema, sourceSchema);
  console.log(
    JSON.stringify({
      server: query("postgres", "SHOW server_version;"),
      migrationCount: names.length,
      catalogCounts: catalogCounts(sourceDatabase),
      schemaSha256: createHash("sha256").update(sourceSchema).digest("hex"),
      backupFormat: "custom",
      restoreVerified: true
    })
  );
});
