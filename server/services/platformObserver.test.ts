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
