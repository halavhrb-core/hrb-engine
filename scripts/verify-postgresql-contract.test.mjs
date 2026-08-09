import test from "node:test";
import assert from "node:assert/strict";
import { inspectContent } from "./verify-postgresql-contract.mjs";

test("accepts PostgreSQL Drizzle configuration", () => {
  const source = `import { pgTable } from "drizzle-orm/pg-core";\nexport const users = pgTable("users", {});\nconst config = { dialect: "postgresql" };`;
  assert.deepEqual(inspectContent(source, "schema.ts"), []);
});

test("detects every prohibited MySQL contract", () => {
  const source = `import mysql from "mysql2/promise";\nimport { mysqlTable, mysqlEnum } from "drizzle-orm/mysql-core";\nconst config = { dialect: "mysql" };`;
  const rules = new Set(inspectContent(source, "schema.ts").map(({ rule }) => rule));
  assert.deepEqual(rules, new Set(["MYSQL_DRIVER", "DRIZZLE_MYSQL", "MYSQL_SCHEMA", "MYSQL_DIALECT"]));
});

test("does not flag prose containing the word MySQL", () => {
  assert.deepEqual(inspectContent("Migration note: remove MySQL safely.", "README.md"), []);
});
