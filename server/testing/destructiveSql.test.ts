import { describe, expect, it } from "vitest";
import { findDestructiveStatements, findSeedDataStatements, stripSqlComments } from "./destructiveSql";

/**
 * The point of these matchers is that they must stay strict where it matters. A
 * looser guard that merely turns the four red tests green would be worse than the
 * broken one, because it would silently permit a real DROP TABLE.
 */
describe("destructive SQL detection", () => {
  it("does not flag ON DELETE as a destructive statement", () => {
    const sql = `CREATE TABLE a (id int, b_id int NOT NULL REFERENCES b(id) ON DELETE RESTRICT);`;
    expect(findDestructiveStatements(sql)).toEqual([]);
  });

  it("does not flag ON DELETE CASCADE either", () => {
    expect(findDestructiveStatements(`REFERENCES users(id) ON DELETE CASCADE`)).toEqual([]);
  });

  it("does not flag prose in comments", () => {
    const sql = `-- additive/idempotent; no DROP, DELETE, or seed data.\nCREATE TABLE a (id int);`;
    expect(findDestructiveStatements(sql)).toEqual([]);
  });

  it("does not flag a column merely named after the keyword", () => {
    expect(findDestructiveStatements(`CREATE TABLE a (deleted_at timestamptz, drop_ship boolean);`)).toEqual([]);
  });

  it("flags DELETE FROM", () => {
    expect(findDestructiveStatements(`DELETE FROM inventory_items WHERE id = 3;`)).toContain("DELETE FROM");
  });

  it("flags TRUNCATE", () => {
    expect(findDestructiveStatements(`TRUNCATE TABLE audit_log;`)).toContain("TRUNCATE");
  });

  it("flags DROP TABLE", () => {
    expect(findDestructiveStatements(`DROP TABLE IF EXISTS warehouses;`)).toContain("DROP TABLE");
  });

  it("flags DROP COLUMN", () => {
    expect(findDestructiveStatements(`ALTER TABLE warehouses DROP COLUMN code;`)).toContain("DROP COLUMN");
  });

  it("flags DROP CONSTRAINT, which can silently remove isolation", () => {
    expect(findDestructiveStatements(`ALTER TABLE x DROP CONSTRAINT x_tenant_fk;`)).toContain("DROP CONSTRAINT");
  });

  it("flags an in-place column type change as destructive", () => {
    // Rewriting a column's type can lose data even though no DROP appears.
    expect(findDestructiveStatements(`ALTER TABLE x ALTER COLUMN qty TYPE integer;`)).toContain("ALTER COLUMN TYPE");
  });

  it("flags a DROP hidden after a comment on the same line", () => {
    expect(findDestructiveStatements(`CREATE TABLE a (id int); -- ok\nDROP TABLE a;`)).toContain("DROP TABLE");
  });

  it("does not flag a DROP that is only inside a block comment", () => {
    expect(findDestructiveStatements(`/* DROP TABLE a; */ CREATE TABLE a (id int);`)).toEqual([]);
  });

  it("flags literal seed rows", () => {
    expect(findSeedDataStatements(`INSERT INTO tenants (id, name) VALUES ('demo','Demo');`))
      .toEqual(["INSERT INTO tenants … VALUES"]);
  });

  it("allows a backfill driven by SELECT", () => {
    const sql = `INSERT INTO tenant_map (tenant_id) SELECT DISTINCT tenant_id FROM invoices;`;
    expect(findSeedDataStatements(sql)).toEqual([]);
  });

  it("strips both comment styles", () => {
    expect(stripSqlComments(`a -- x\n/* y */ b`).replace(/\s+/g, " ").trim()).toBe("a b");
  });
});
