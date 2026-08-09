import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import type { CapabilityResponse, HealthResponse, ReadinessResponse } from "@hrb/contracts";
import {
  createDatabaseProbe,
  jsonHeaders,
  loadRuntimeConfig,
  type DatabaseProbe,
  type RuntimeConfig
} from "@hrb/runtime";

const capabilityModules = Object.freeze([
  "accounting",
  "approvals",
  "audit",
  "guarantees",
  "identity",
  "organizations",
  "periods",
  "reporting"
]);

function writeJson(response: ServerResponse, statusCode: number, body: unknown): void {
  response.writeHead(statusCode, jsonHeaders());
  response.end(JSON.stringify(body));
}

export function health(config: RuntimeConfig): HealthResponse {
  return {
    service: "hrb-financial-api",
    status: "ok",
    environment: config.appEnvironment,
    mode: "isolated",
    externalIntegrationsEnabled: false
  };
}

export interface FinancialApi {
  readonly server: Server;
  readonly config: RuntimeConfig;
  close(): Promise<void>;
}

export function createFinancialApi(options: {
  readonly environment?: NodeJS.ProcessEnv;
  readonly databaseProbe?: DatabaseProbe;
} = {}): FinancialApi {
  const config = loadRuntimeConfig(options.environment);
  const databaseProbe = options.databaseProbe ?? createDatabaseProbe(config);

  const server = createServer(async (request: IncomingMessage, response: ServerResponse) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      writeJson(response, 405, { error: "METHOD_NOT_ALLOWED" });
      return;
    }

    const path = new URL(request.url ?? "/", "http:" + "//localhost").pathname;
    if (path === "/health") {
      writeJson(response, 200, health(config));
      return;
    }

    if (path === "/ready") {
      const database = await databaseProbe.check();
      const ready = database.status === "ready";
      const body: ReadinessResponse = {
        service: "hrb-financial-api",
        status: ready ? "ready" : "not_ready",
        environment: config.appEnvironment,
        checks: { configuration: "ready", database: database.status },
        externalIntegrationsEnabled: false
      };
      writeJson(response, ready ? 200 : 503, body);
      return;
    }

    if (path === "/v1/capabilities") {
      const body: CapabilityResponse = {
        service: "hrb-financial-api",
        mode: "isolated",
        modules: capabilityModules,
        outboundIntegrations: "disabled",
        financialPosting: "domain-controlled"
      };
      writeJson(response, 200, body);
      return;
    }

    writeJson(response, 404, { error: "NOT_FOUND" });
  });

  return {
    server,
    config,
    async close() {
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
  const api = createFinancialApi();
  api.server.listen(api.config.port, api.config.host, () => {
    process.stdout.write(`${JSON.stringify({
      event: "financial_api_started",
      environment: api.config.appEnvironment,
      host: api.config.host,
      port: api.config.port,
      integrations: "disabled"
    })}\n`);
  });

  const shutdown = async () => {
    await api.close();
    process.exitCode = 0;
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}

const executedPath = process.argv[1] === undefined ? undefined : resolve(process.argv[1]);
if (executedPath !== undefined && fileURLToPath(import.meta.url) === executedPath) {
  await start();
}
