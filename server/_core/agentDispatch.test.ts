import { randomUUID } from "node:crypto";
import { chmodSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SERVICES } from "../../shared/office-services.mjs";
import { agentDispatchInput, enqueueAgentTask } from "./agentDispatch";

const request = {
  operation: "office-intake",
  service_id: "birth-legacy",
  idempotency_key: "bfce30f0-2579-417a-ac64-edb0681ad2d0",
};
const file = request.idempotency_key + ".json";
let ledger: string;

beforeEach(() => {
  ledger = mkdtempSync(join(tmpdir(), "hrb-dispatch-"));
  vi.stubEnv("HRB_RUNTIME_ZONE", "control");
  vi.stubEnv("HRB_TASK_LEDGER_DIR", ledger);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  rmSync(ledger, { recursive: true, force: true });
});

describe("TASK_LEDGER service dispatch", () => {
  it("commits one record across concurrent enqueues and acknowledges retries after reload", async () => {
    vi.stubEnv("DATABASE_URL", "private-test-db");
    vi.stubEnv("REDIS_URL", "private-test-cache");
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const receipts = await Promise.all(Array.from({ length: 24 }, () => enqueueAgentTask(request)));
    expect(receipts.filter(r => r.status === "QUEUED")).toHaveLength(1);
    expect(receipts.filter(r => r.status === "DUPLICATE")).toHaveLength(23);
    vi.resetModules();
    const reloaded = await import("./agentDispatch");
    expect(await reloaded.enqueueAgentTask(request)).toEqual({
      status: "DUPLICATE", idempotency_key: request.idempotency_key,
    });
    expect(readdirSync(ledger)).toEqual([file]);
    const target = join(ledger, file);
    expect(statSync(target).mode & 0o777).toBe(0o600);
    expect(JSON.parse(readFileSync(target, "utf8"))).toEqual({
      ...request, source_agent: "showcase-hosting", via_agent: "coordinator", destination_agent: "saudi-compliance",
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("preserves the original record on service and route conflicts and routes the return via control", async () => {
    await enqueueAgentTask(request);
    const original = readFileSync(join(ledger, file), "utf8");
    const reverse = { ...request, operation: "office-catalogue" };
    await expect(enqueueAgentTask(reverse)).rejects.toThrow("AGENT_DISPATCH_CONFLICT");
    await expect(enqueueAgentTask({ ...request, service_id: "tax" })).rejects.toThrow("AGENT_DISPATCH_CONFLICT");
    expect(readFileSync(join(ledger, file), "utf8")).toEqual(original);
    const receipt = await enqueueAgentTask({ ...reverse, idempotency_key: randomUUID() });
    expect(JSON.parse(readFileSync(join(ledger, receipt.idempotency_key + ".json"), "utf8"))).toEqual({
      ...reverse, idempotency_key: receipt.idempotency_key,
      source_agent: "saudi-compliance", via_agent: "coordinator", destination_agent: "showcase-hosting",
    });
  });

  it("restricts input to public service identifiers, approved operations and canonical UUIDv4 keys", async () => {
    expect(SERVICES).toHaveLength(40);
    for (const service of SERVICES) expect(agentDispatchInput.safeParse({ ...request, service_id: service.id }).success).toBe(true);
    for (const invalid of [
      { source_agent: "accounting" }, { destination_agent: "showcase-publishing" }, { via_agent: "coordinator" },
      { tenant_id: "example" }, { user: "x" }, { credentials: "x" }, { payload: { national_id: "x" } },
      { service_id: "birth-legacy?data=x" }, { operation: "__proto__" }, { operation: "export" },
      { idempotency_key: "../key" }, { idempotency_key: request.idempotency_key.toUpperCase() },
      { idempotency_key: request.idempotency_key.replace("-417a", "-117a") },
    ]) await expect(enqueueAgentTask({ ...request, ...invalid })).rejects.toThrow("AGENT_DISPATCH_INVALID");
    expect(readdirSync(ledger)).toEqual([]);
  });

  it("fails closed on any runtime other than control", async () => {
    for (const zone of ["sovereign", "showcase", "", undefined]) {
      vi.stubEnv("HRB_RUNTIME_ZONE", zone);
      await expect(enqueueAgentTask(request)).rejects.toThrow("AGENT_DISPATCH_CONTROL_ONLY");
    }
    expect(readdirSync(ledger)).toEqual([]);
  });

  it("rejects missing, public and symlink ledger paths and never follows a symlink record", async () => {
    const alias = join(ledger, "alias");
    symlinkSync(ledger, alias);
    for (const path of [undefined, "relative", join(ledger, "missing"), alias]) {
      vi.stubEnv("HRB_TASK_LEDGER_DIR", path);
      await expect(enqueueAgentTask(request)).rejects.toThrow("AGENT_DISPATCH_LEDGER_UNAVAILABLE");
    }
    vi.stubEnv("HRB_TASK_LEDGER_DIR", ledger);
    chmodSync(ledger, 0o755);
    await expect(enqueueAgentTask(request)).rejects.toThrow("AGENT_DISPATCH_LEDGER_UNAVAILABLE");
    chmodSync(ledger, 0o700);
    symlinkSync(alias, join(ledger, file));
    await expect(enqueueAgentTask(request)).rejects.toThrow("AGENT_DISPATCH_LEDGER_UNAVAILABLE");
    expect(readdirSync(ledger).sort()).toEqual(["alias", file]);
  });
});
