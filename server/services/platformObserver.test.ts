import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { inspectPlatform, taskProgress } from "./platformObserver";
const created: string[] = [];
afterEach(() => { for (const dir of created.splice(0)) fs.rmSync(dir, { recursive: true, force: true }); });
describe("platform observer", () => {
  it("calculates task progress", () => expect(taskProgress({ completed_steps: ["a", "b"], remaining_steps: ["c"] })).toBe(67));
  it("detects integration and MySQL remnants", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "hrb-observer-")); created.push(root);
    for (const d of ["client/src", "server", "drizzle"]) fs.mkdirSync(path.join(root, d), { recursive: true });
    fs.writeFileSync(path.join(root, "client/src/Accounting.tsx"), "accounting invoice");
    fs.writeFileSync(path.join(root, "server/accounting.ts"), "accounting api");
    fs.writeFileSync(path.join(root, "server/accounting.test.ts"), "accounting test");
    fs.writeFileSync(path.join(root, "drizzle/schema.ts"), "mysqlTable('journal')");
    const report = inspectPlatform("accounting", root);
    expect(report.integration).toMatchObject({ ui: true, api: true, database: true, tests: true, postgresql_clean: false });
  });
});

describe("platform observer operational signal hygiene", () => {
  it("does not count tests, docs, or Drizzle metadata as live MySQL remnants", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "hrb-observer-hygiene-")); created.push(root);
    for (const d of ["client/src", "server", "drizzle/meta", "docs/operations"]) fs.mkdirSync(path.join(root, d), { recursive: true });
    fs.writeFileSync(path.join(root, "client/src/App.tsx"), '<input placeholder="Search" />');
    fs.writeFileSync(path.join(root, "server/runtime.ts"), "export const ok = true;");
    fs.writeFileSync(path.join(root, "server/runtime.test.ts"), "const historical = 'mysql';");
    fs.writeFileSync(path.join(root, "drizzle/meta/0001_snapshot.json"), '{"dialect":"mysql"}');
    fs.writeFileSync(path.join(root, "docs/operations/OLD.md"), "MySQL migration history");
    const report = inspectPlatform("all", root);
    expect(report.integration.postgresql_clean).toBe(true);
    expect(report.mysql_files).toEqual([]);
    expect(report.placeholder_files).toEqual([]);
  });

  it("still detects a live runtime MySQL dependency and explicit unfinished marker", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "hrb-observer-live-")); created.push(root);
    for (const d of ["client/src", "server", "drizzle"]) fs.mkdirSync(path.join(root, d), { recursive: true });
    fs.writeFileSync(path.join(root, "server/runtime.ts"), "const db = mysql.createConnection(); // TODO remove");
    const report = inspectPlatform("all", root);
    expect(report.integration.postgresql_clean).toBe(false);
    expect(report.mysql_files).toContain("server/runtime.ts");
    expect(report.placeholder_files).toContain("server/runtime.ts");
  });

  it("does not call a fail-closed connection check misleading success", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "hrb-observer-provider-")); created.push(root);
    for (const d of ["client/src", "server", "drizzle"]) fs.mkdirSync(path.join(root, d), { recursive: true });
    fs.writeFileSync(path.join(root, "server/provider.ts"), [
      "const router = {",
      "  saveApiKey: () => ({ success: true }),",
      "  testConnection: platformOwnerProcedure.mutation(async () => {",
      "    return { success: false, status: 'DEGRADED' };",
      "  }),",
      "  usageStats: platformOwnerProcedure.query(() => [])",
      "};",
    ].join("\n"));
    const report = inspectPlatform("all", root);
    expect(report.misleading_success_files).toEqual([]);
  });

  it("detects a connection check that claims success without a real probe", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "hrb-observer-misleading-")); created.push(root);
    for (const d of ["client/src", "server", "drizzle"]) fs.mkdirSync(path.join(root, d), { recursive: true });
    fs.writeFileSync(path.join(root, "server/provider.ts"), [
      "const router = {",
      "  testConnection: platformOwnerProcedure.mutation(async () => {",
      "    return { success: true, isConfigured: true };",
      "  }),",
      "  usageStats: platformOwnerProcedure.query(() => [])",
      "};",
    ].join("\n"));
    const report = inspectPlatform("all", root);
    expect(report.misleading_success_files).toContain("server/provider.ts");
  });
});

describe("platform observer semantic markers", () => {
  it("does not treat a prohibited MySQL declaration or lowercase todo business state as a live defect", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "hrb-observer-semantics-")); created.push(root);
    for (const d of ["client/src", "server", "drizzle", "config"]) fs.mkdirSync(path.join(root, d), { recursive: true });
    fs.writeFileSync(path.join(root, "config/domains.yaml"), "database:\n  engine: postgresql\nprohibited:\n  - mysql\n");
    fs.writeFileSync(path.join(root, "server/projects.ts"), 'const status = "todo";');
    const report = inspectPlatform("all", root);
    expect(report.integration.postgresql_clean).toBe(true);
    expect(report.mysql_files).toEqual([]);
    expect(report.placeholder_files).toEqual([]);
  });
});