import { randomUUID } from "node:crypto";
import { mkdtempSync, promises as fs, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enqueueAgentTask } from "./agentDispatch";
import { repairAgentDispatch } from "./agentRepair";

const task = { operation: "office-intake", service_id: "tax", idempotency_key: randomUUID() };
const failure = (code: string) => Object.assign(new Error("private connector details"), { code });
let dir: string;
let file: string;
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), "hrb-repair-"));
  file = join(dir, task.idempotency_key + ".json");
  vi.stubEnv("HRB_RUNTIME_ZONE", "control");
  vi.stubEnv("HRB_TASK_LEDGER_DIR", dir);
  await enqueueAgentTask(task);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

describe("coordinator and integrations TASK_LEDGER recovery", () => {
  it("coalesces duplicate checks and reopens a stale connector without replaying work", async () => {
    const original = readFileSync(file);
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const open = vi.spyOn(fs, "open").mockRejectedValueOnce(failure("ESTALE"));
    const receipts = await Promise.all(Array.from({ length: 10 }, () => repairAgentDispatch(task)));
    expect(open).toHaveBeenCalledTimes(2);
    for (const receipt of receipts) expect(receipt).toEqual({
      state: "RECOVERED", attempts: 2, coordinator: "coordinator", connector_agent: "integrations",
      connector: "TASK_LEDGER", idempotency_key: task.idempotency_key,
    });
    expect(await repairAgentDispatch(task)).toMatchObject({ state: "VERIFIED", attempts: 1 });
    expect(fetch).not.toHaveBeenCalled();
    expect(readFileSync(file)).toEqual(original);
    expect(readdirSync(dir)).toEqual([task.idempotency_key + ".json"]);
  });

  it("stops at three transient attempts and does not return underlying errors or paths", async () => {
    const open = vi.spyOn(fs, "open").mockRejectedValue(failure("ETIMEDOUT"));
    const receipt = await repairAgentDispatch(task);
    expect(receipt).toMatchObject({ state: "RETRY_EXHAUSTED", attempts: 3 });
    expect(open).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(receipt)).not.toContain("private connector details");
    expect(JSON.stringify(receipt)).not.toContain(dir);
  });

  it("never retries denied access, replaces a conflicting record or accepts changed content", async () => {
    const open = vi.spyOn(fs, "open").mockRejectedValueOnce(failure("EACCES"));
    expect(await repairAgentDispatch(task)).toMatchObject({ state: "BLOCKED", attempts: 1 });
    expect(open).toHaveBeenCalledTimes(1);
    const reverse = { ...task, operation: "office-catalogue" };
    const results = await Promise.all([repairAgentDispatch(task), repairAgentDispatch(reverse)]);
    expect(results.map(r => r.state)).toEqual(["VERIFIED", "BLOCKED"]);
    const returned = { ...reverse, idempotency_key: randomUUID() };
    await enqueueAgentTask(returned);
    expect(await repairAgentDispatch(returned)).toMatchObject({ state: "VERIFIED" });
    writeFileSync(file, readFileSync(file, "utf8").replace("coordinator", "unavailable"));
    expect(await repairAgentDispatch(task)).toMatchObject({ state: "BLOCKED", attempts: 1 });
    expect(readFileSync(file, "utf8")).toContain("unavailable");
  });

  it("rejects caller-defined connector options, non-control zones and unsafe or missing records", async () => {
    for (const extra of [{ url: "https://invalid.example/" }, { command: "x" }, { tenant_id: "test" }]) {
      await expect(repairAgentDispatch({ ...task, ...extra })).rejects.toThrow("AGENT_DISPATCH_INVALID");
    }
    const missing = { ...task, idempotency_key: randomUUID() };
    expect(await repairAgentDispatch(missing)).toMatchObject({ state: "BLOCKED", attempts: 1 });
    symlinkSync(file, join(dir, missing.idempotency_key + ".json"));
    expect(await repairAgentDispatch(missing)).toMatchObject({ state: "BLOCKED", attempts: 1 });
    vi.stubEnv("HRB_TASK_LEDGER_DIR", undefined);
    expect(await repairAgentDispatch(task)).toMatchObject({ state: "BLOCKED", attempts: 0 });
    vi.stubEnv("HRB_RUNTIME_ZONE", "showcase");
    await expect(repairAgentDispatch(task)).rejects.toThrow("AGENT_DISPATCH_CONTROL_ONLY");
  });
});
