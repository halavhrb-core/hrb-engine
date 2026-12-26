import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { inspectPlatform, taskProgress, readObserverOverview } from "./platformObserver";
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


describe("platform observer signal precision", () => {
  it("ignores UI placeholder attributes and prose-only MySQL history", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "hrb-observer-")); created.push(root);
    for (const d of ["client/src", "server", "drizzle", "docs/operations", "config"]) fs.mkdirSync(path.join(root, d), { recursive: true });
    fs.writeFileSync(path.join(root, "client/src/Form.tsx"), '<input placeholder="اسم العميل" />');
    fs.writeFileSync(path.join(root, "server/service.ts"), "// migrated from MySQL; PostgreSQL is authoritative");
    fs.writeFileSync(path.join(root, "drizzle/schema.ts"), "export const schema = 'postgresql';");
    const report = inspectPlatform("all", root);
    expect(report.counts.placeholders).toBe(0);
    expect(report.integration.postgresql_clean).toBe(true);
  });

  it("keeps real operational placeholders visible", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "hrb-observer-")); created.push(root);
    for (const d of ["client/src", "server", "drizzle"]) fs.mkdirSync(path.join(root, d), { recursive: true });
    fs.writeFileSync(path.join(root, "client/src/FutureModule.tsx"), "export const FutureModule = () => <InDevelopment />;");
    fs.writeFileSync(path.join(root, "server/api.ts"), "export const api = true;");
    fs.writeFileSync(path.join(root, "drizzle/schema.ts"), "export const schema = true;");
    const report = inspectPlatform("all", root);
    expect(report.placeholder_files).toContain("client/src/FutureModule.tsx");
  });

  it("does not call an honest failed connection check misleading success", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "hrb-observer-")); created.push(root);
    for (const d of ["client/src", "server", "drizzle"]) fs.mkdirSync(path.join(root, d), { recursive: true });
    fs.writeFileSync(path.join(root, "server/provider.ts"), 'export const provider = { testConnection: procedure.mutation(async () => { const message = "لم يُنفذ طلب خارجي"; return { success: false, status: "DEGRADED", message }; }), usage: true };');
    const report = inspectPlatform("all", root);
    expect(report.misleading_success_files).toEqual([]);
  });
});

describe("platform ledger compatibility", () => {
  it("retains legacy identifier and title without inventing evidence", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "hrb-observer-")); created.push(root);
    fs.mkdirSync(path.join(root, "docs/operations"), { recursive: true });
    fs.writeFileSync(path.join(root, "docs/operations/TASK_LEDGER.json"), JSON.stringify({ tasks: [
      { id: "legacy-1", title: "Legacy task", status: "COMPLETED" },
      { task_id: "current-1", objective: "Current task", status: "VERIFYING", progress_percent: 70, evidence_links: [] }
    ] }));
    const result = readObserverOverview(root);
    expect(result.tasks).toMatchObject([
      { task_id: "legacy-1", objective: "Legacy task", status: "COMPLETED", evidence_links: [] },
      { task_id: "current-1", objective: "Current task", status: "VERIFYING", progress_percent: 70, evidence_links: [] },
    ]);
  });
});
