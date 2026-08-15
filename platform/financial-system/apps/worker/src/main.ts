import { createServer, type Server } from "node:http";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  createDatabaseProbe,
  jsonHeaders,
  loadRuntimeConfig,
  type DatabaseProbe,
  type DatabaseStatus,
  type RuntimeConfig
} from "@hrb/runtime";

export const workerCapabilities = Object.freeze({
  databaseWatchdog: "enabled",
  documentExtraction: "disabled",
  outboundIntegrations: "disabled",
  financialPosting: "prohibited"
});

export interface FinancialWorker {
  readonly server: Server;
  readonly config: RuntimeConfig;
  start(): void;
  close(): Promise<void>;
}

export function createFinancialWorker(options: {
  readonly environment?: NodeJS.ProcessEnv;
  readonly databaseProbe?: DatabaseProbe;
  readonly intervalMs?: number;
} = {}): FinancialWorker {
  const config = loadRuntimeConfig(options.environment, {
    portVariable: "WORKER_HTTP_PORT",
    defaultPort: 3001
  });
  const databaseProbe = options.databaseProbe ?? createDatabaseProbe(config);
  const intervalMs = options.intervalMs ?? 5_000;
  if (!Number.isInteger(intervalMs) || intervalMs < 250) throw new Error("INVALID_WORKER_INTERVAL");

  let lastDatabaseStatus: DatabaseStatus = { status: "unconfigured" };
  let lastCheckedAt: string | null = null;
  let timer: NodeJS.Timeout | undefined;

  const check = async () => {
    lastDatabaseStatus = await databaseProbe.check();
    lastCheckedAt = new Date().toISOString();
  };

  const server = createServer((request, response) => {
    const path = new URL(request.url ?? "/", "http:" + "//localhost").pathname;
    if ((request.method === "GET" || request.method === "HEAD") && path === "/health") {
      const ready = lastDatabaseStatus.status === "ready";
      response.writeHead(ready ? 200 : 503, jsonHeaders());
      response.end(JSON.stringify({
        service: "hrb-financial-worker",
        status: ready ? "ready" : "not_ready",
        database: lastDatabaseStatus.status,
        lastCheckedAt,
        capabilities: workerCapabilities
      }));
      return;
    }
    response.writeHead(404, jsonHeaders());
    response.end(JSON.stringify({ error: "NOT_FOUND" }));
  });

  return {
    server,
    config,
    start() {
      if (timer !== undefined) return;
      void check();
      timer = setInterval(() => void check(), intervalMs);
      timer.unref();
      server.listen(config.port, config.host);
    },
    async close() {
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
      if (server.listening) {
        await new Promise<void>((resolveClose, reject) => {
          server.close((error) => error ? reject(error) : resolveClose());
        });
      }
      await databaseProbe.close();
    }
  };
}

async function start(): Promise<void> {
  const worker = createFinancialWorker();
  worker.start();
  process.stdout.write(`${JSON.stringify({
    event: "financial_worker_started",
    environment: worker.config.appEnvironment,
    integrations: "disabled",
    financialPosting: "prohibited"
  })}\n`);
  const shutdown = async () => {
    await worker.close();
    process.exitCode = 0;
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}

const executedPath = process.argv[1] === undefined ? undefined : resolve(process.argv[1]);
if (executedPath !== undefined && fileURLToPath(import.meta.url) === executedPath) {
  await start();
}
