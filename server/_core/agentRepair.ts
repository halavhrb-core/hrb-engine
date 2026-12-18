import { constants, promises as fs } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { z } from "zod";
import { agentDispatchInput } from "./agentDispatch";

type Dispatch = z.infer<typeof agentDispatchInput>;
const transient = new Set(["EAGAIN", "EBUSY", "EINTR", "ESTALE", "ETIMEDOUT", "ECONNRESET"]);
const delays = [0, 50, 150];

// Reconnect to the configured TASK_LEDGER volume from scratch on each attempt.
// Never replay a downstream operation or trust a path/URL from the caller.
async function verifyRecord(dir: string, key: string, expected: Buffer) {
  if (!process.getuid || !isAbsolute(dir) || await fs.realpath(dir) !== resolve(dir)) return false;
  const uid = process.getuid();
  const root = await fs.lstat(dir);
  if (!root.isDirectory() || root.uid !== uid || (root.mode & 0o777) !== 0o700) return false;
  const file = await fs.open(join(dir, key + ".json"), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.uid !== uid || (stat.mode & 0o777) !== 0o600 || stat.size !== expected.length) return false;
    const buffer = Buffer.alloc(expected.length + 1);
    const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
    return bytesRead === expected.length && expected.equals(buffer.subarray(0, bytesRead));
  } finally {
    await file.close();
  }
}

async function checkConnector(dir: string, task: Dispatch) {
  const { operation, service_id, idempotency_key } = task;
  const [source_agent, destination_agent] = operation === "office-intake"
    ? ["showcase-hosting", "saudi-compliance"] : ["saudi-compliance", "showcase-hosting"];
  const expected = Buffer.from(JSON.stringify({
    operation, service_id, idempotency_key, via_agent: "coordinator", source_agent, destination_agent,
  }) + "\n");
  let state: "BLOCKED" | "RECOVERED" | "VERIFIED" | "RETRY_EXHAUSTED" = "BLOCKED";
  let attempts = 0;
  for (const delay of delays) {
    if (delay) await sleep(delay);
    if (process.env.HRB_RUNTIME_ZONE !== "control" || !dir || process.env.HRB_TASK_LEDGER_DIR !== dir) break;
    attempts++;
    try {
      if (await verifyRecord(dir, idempotency_key, expected)) state = attempts === 1 ? "VERIFIED" : "RECOVERED";
      break;
    } catch (error) {
      if (!transient.has((error as NodeJS.ErrnoException)?.code ?? "")) break;
      if (attempts === delays.length) state = "RETRY_EXHAUSTED";
    }
  }
  return { state, attempts, idempotency_key, coordinator: "coordinator", connector_agent: "integrations", connector: "TASK_LEDGER" };
}

// Share concurrent checks for the same committed task only. Re-verify later
// requests, including after restart, instead of recycling a stale success.
const running = new Map<string, ReturnType<typeof checkConnector>>();
export async function repairAgentDispatch(input: unknown) {
  if (process.env.HRB_RUNTIME_ZONE !== "control") throw new Error("AGENT_DISPATCH_CONTROL_ONLY");
  const parsed = agentDispatchInput.safeParse(input);
  if (!parsed.success) throw new Error("AGENT_DISPATCH_INVALID");
  const dir = process.env.HRB_TASK_LEDGER_DIR ?? "";
  const key = JSON.stringify([dir, parsed.data]);
  const previous = running.get(key);
  if (previous) return previous;
  const job = checkConnector(dir, parsed.data).finally(() => { running.delete(key); });
  running.set(key, job);
  return job;
}
