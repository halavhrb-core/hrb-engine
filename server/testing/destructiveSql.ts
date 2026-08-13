/**
 * Detect genuinely destructive SQL in a migration.
 *
 * The naive guard was `expect(source).not.toMatch(/\bDELETE\b/i)`. A word-boundary
 * match cannot distinguish a destructive `DELETE FROM` statement from
 * `REFERENCES parent(id) ON DELETE RESTRICT` — which is a *protective* foreign-key
 * action that forbids deleting a parent row while children exist. The same applies
 * to `DROP`: `ALTER TABLE … DROP COLUMN` is destructive, while `ON DELETE …` and a
 * comment reading "no DROP, DELETE, or seed data" are not.
 *
 * The result was four permanently red tests on the main branch. Because they were
 * red for a reason nobody could act on, their signal was worthless: an actually
 * destructive migration would have produced the same failure everyone had learned
 * to ignore. A test that cannot pass is not a safety net.
 *
 * These matchers key on statement position rather than the bare keyword: DELETE
 * must be followed by FROM to be a statement, and DROP must be followed by an
 * object kind. Comments are stripped first so prose about DROP is not evidence of
 * one.
 */

export function stripSqlComments(sql: string): string {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\n]*/g, " ");
}

const DESTRUCTIVE_PATTERNS: Array<{ name: string; pattern: RegExp }> = [
  { name: "DELETE FROM", pattern: /\bDELETE\s+FROM\b/i },
  { name: "TRUNCATE", pattern: /\bTRUNCATE\b/i },
  { name: "DROP TABLE", pattern: /\bDROP\s+TABLE\b/i },
  { name: "DROP COLUMN", pattern: /\bDROP\s+COLUMN\b/i },
  { name: "DROP SCHEMA", pattern: /\bDROP\s+SCHEMA\b/i },
  { name: "DROP DATABASE", pattern: /\bDROP\s+DATABASE\b/i },
  { name: "DROP INDEX", pattern: /\bDROP\s+INDEX\b/i },
  { name: "DROP CONSTRAINT", pattern: /\bDROP\s+CONSTRAINT\b/i },
  { name: "DROP TYPE", pattern: /\bDROP\s+TYPE\b/i },
  { name: "DROP VIEW", pattern: /\bDROP\s+(?:MATERIALIZED\s+)?VIEW\b/i },
  { name: "DROP FUNCTION", pattern: /\bDROP\s+FUNCTION\b/i },
  { name: "DROP TRIGGER", pattern: /\bDROP\s+TRIGGER\b/i },
  { name: "ALTER COLUMN TYPE", pattern: /\bALTER\s+COLUMN\s+\S+\s+TYPE\b/i },
];

/** Names of destructive operations found in the SQL, empty when the file is additive. */
export function findDestructiveStatements(sql: string): string[] {
  const body = stripSqlComments(sql);
  return DESTRUCTIVE_PATTERNS.filter(({ pattern }) => pattern.test(body)).map(({ name }) => name);
}

/**
 * Seed data means literal rows written by a migration. Inserts driven by SELECT
 * are backfills of existing data, not fabricated content, so they are allowed.
 */
export function findSeedDataStatements(sql: string): string[] {
  const body = stripSqlComments(sql);
  const found: string[] = [];
  // Array.from rather than for-of: the project targets a lib without
  // downlevelIteration, so iterating a RegExpStringIterator directly fails
  // typecheck — and typecheck is a deploy gate.
  for (const match of Array.from(body.matchAll(/\bINSERT\s+INTO\s+([a-z_][a-z0-9_.]*)([\s\S]*?)(?=;|$)/gi))) {
    const [, table, tail] = match;
    if (/\bVALUES\s*\(/i.test(tail)) found.push(`INSERT INTO ${table} … VALUES`);
  }
  return found;
}
