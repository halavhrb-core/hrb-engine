import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { link, open, realpath, unlink } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { z } from "zod";
import { SERVICES } from "../../shared/office-services.mjs";

// An owner may request a service handoff, never select a sender or receiver.
const routes = {
  "office-intake": { source_agent: "showcase-hosting", destination_agent: "saudi-compliance" },
  "office-catalogue": { source_agent: "saudi-compliance", destination_agent: "showcase-hosting" },
} as const;
const serviceIds = new Set(SERVICES.map(service => service.id));
export const agentDispatchInput = z.strictObject({
  operation: z.enum(["office-intake", "office-catalogue"]),
  service_id: z.string().refine(id => serviceIds.has(id)),
  idempotency_key: z.string().length(36).regex(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/),
});

// TASK_LEDGER is a persistent private POSIX volume shared by all coordinators
// under one UID. Consumers must retain committed JSON records as dedupe keys.
// A hard link publishes a fully synced record atomically without replacing it.
async function publishOnce(key: string, body: string) {
  const dir = process.env.HRB_TASK_LEDGER_DIR;
  if (!dir || !isAbsolute(dir) || await realpath(dir) !== resolve(dir) || !process.getuid) {
    throw new Error("Unsafe ledger");
  }
  const uid = process.getuid();
  const directory = await open(dir, constants.O_DIRECTORY | constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await directory.stat();
    if (info.uid !== uid || (info.mode & 0o777) !== 0o700) throw new Error("Unsafe permissions");
    const target = join(dir, key + ".json");
    const temp = join(dir, "." + randomUUID() + ".tmp");
    const handle = await open(temp, "wx", 0o600);
    try {
      try {
        await handle.writeFile(body);
        await handle.sync();
      } finally {
        await handle.close();
      }
      try {
        await link(temp, target);
        return "QUEUED" as const;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        const saved = await open(target, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
        try {
          const stat = await saved.stat();
          if (!stat.isFile() || stat.uid !== uid || (stat.mode & 0o777) !== 0o600) throw new Error("Unsafe record");
          if (stat.size !== Buffer.byteLength(body) || await saved.readFile("utf8") !== body) return "CONFLICT" as const;
          return "DUPLICATE" as const;
        } finally {
          await saved.close();
        }
      }
    } finally {
      await unlink(temp);
      await directory.sync();
    }
  } finally {
    await directory.close();
  }
}

export async function enqueueAgentTask(input: unknown) {
  if (process.env.HRB_RUNTIME_ZONE !== "control") throw new Error("AGENT_DISPATCH_CONTROL_ONLY");
  const result = agentDispatchInput.safeParse(input);
  if (!result.success) throw new Error("AGENT_DISPATCH_INVALID");
  const { operation, service_id, idempotency_key } = result.data;
  const record = { operation, service_id, idempotency_key, via_agent: "coordinator", ...routes[operation] };
  const status = await publishOnce(idempotency_key, JSON.stringify(record) + "\n").catch(() => {
    throw new Error("AGENT_DISPATCH_LEDGER_UNAVAILABLE");
  });
  if (status === "CONFLICT") throw new Error("AGENT_DISPATCH_CONFLICT");
  return { status, idempotency_key };
}
