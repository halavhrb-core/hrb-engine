import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import type {
  CapabilityResponse,
  FinancialContext,
  HealthResponse,
  ReadinessResponse
} from "@hrb/contracts";
import {
  createDatabaseProbe,
  jsonHeaders,
  loadRuntimeConfig,
  type DatabaseProbe,
  type RuntimeConfig
} from "@hrb/runtime";
import {
  AccountingStoreError,
  createAccountingStore,
  type AccountingStore,
  type JournalLifecycleAction
} from "./accounting.js";
import {
  AuthenticationError,
  createFinancialAuthenticator,
  type FinancialAuthenticator,
  type FinancialIdentity
} from "./auth.js";
import {
  ApiInputError,
  parseGeneralLedgerQuery,
  parseJournalDraftRequest,
  parseLifecycleRequest,
  parseReportRange,
  requireUuid
} from "./input.js";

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

function writeJson(
  request: IncomingMessage,
  response: ServerResponse,
  statusCode: number,
  body: unknown,
  extraHeaders: Readonly<Record<string, string>> = {}
): void {
  response.writeHead(statusCode, { ...jsonHeaders(), ...extraHeaders });
  response.end(request.method === "HEAD" ? undefined : JSON.stringify(body));
}

function methodNotAllowed(
  request: IncomingMessage,
  response: ServerResponse,
  allowed: readonly string[]
): void {
  writeJson(
    request,
    response,
    405,
    { error: "METHOD_NOT_ALLOWED" },
    { allow: allowed.join(", ") }
  );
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

function toFinancialContext(
  identity: FinancialIdentity,
  requestId: string
): FinancialContext {
  return {
    tenantId: identity.tenantId,
    legalEntityId: identity.legalEntityId,
    ...(identity.branchId ? { branchId: identity.branchId } : {}),
    actorId: identity.actorId,
    sessionId: identity.sessionId,
    requestId,
    correlationId: randomUUID()
  };
}

async function handleAccountingRequest(
  request: IncomingMessage,
  response: ServerResponse,
  url: URL,
  requestId: string,
  authenticator: FinancialAuthenticator,
  accountingStore: AccountingStore
): Promise<boolean> {
  if (!url.pathname.startsWith("/v1/accounting/")) return false;
  const identity = await authenticator.authenticate(request);
  const context = toFinancialContext(identity, requestId);

  if (url.pathname === "/v1/accounting/accounts") {
    if (request.method !== "GET" && request.method !== "HEAD") {
      methodNotAllowed(request, response, ["GET", "HEAD"]);
      return true;
    }
    const accounts = await accountingStore.listAccounts(context);
    writeJson(request, response, 200, {
      data: accounts,
      context: {
        legalEntityId: context.legalEntityId,
        branchScope: identity.branchScope,
        ...(context.branchId ? { branchId: context.branchId } : {})
      },
      requestId
    });
    return true;
  }

  if (url.pathname === "/v1/accounting/reports/trial-balance") {
    if (request.method !== "GET" && request.method !== "HEAD") {
      methodNotAllowed(request, response, ["GET", "HEAD"]);
      return true;
    }
    const data = await accountingStore.trialBalance(
      context,
      parseReportRange(url)
    );
    writeJson(request, response, 200, { data, requestId });
    return true;
  }

  if (url.pathname === "/v1/accounting/reports/general-ledger") {
    if (request.method !== "GET" && request.method !== "HEAD") {
      methodNotAllowed(request, response, ["GET", "HEAD"]);
      return true;
    }
    const data = await accountingStore.generalLedger(
      context,
      parseGeneralLedgerQuery(url)
    );
    writeJson(request, response, 200, { data, requestId });
    return true;
  }

  if (url.pathname === "/v1/accounting/journal-entries") {
    if (request.method !== "POST") {
      methodNotAllowed(request, response, ["POST"]);
      return true;
    }
    const parsed = await parseJournalDraftRequest(request);
    const result = await accountingStore.createJournalDraft(
      context,
      parsed.command,
      parsed.idempotency
    );
    writeJson(
      request,
      response,
      result.replayed ? 200 : 201,
      result,
      { "idempotency-replayed": String(result.replayed) }
    );
    return true;
  }

  const lifecycleMatch = url.pathname.match(
    /^\/v1\/accounting\/journal-entries\/([^/]+)\/(submit|approve|reject|post)$/
  );
  if (lifecycleMatch !== null) {
    if (request.method !== "POST") {
      methodNotAllowed(request, response, ["POST"]);
      return true;
    }
    const entryId = requireUuid(lifecycleMatch[1]);
    const action = lifecycleMatch[2] as JournalLifecycleAction;
    const parsed = await parseLifecycleRequest(request, action);
    const result = await accountingStore.transitionJournal(
      context,
      entryId,
      action,
      parsed.reason,
      parsed.idempotency
    );
    writeJson(
      request,
      response,
      200,
      result,
      { "idempotency-replayed": String(result.replayed) }
    );
    return true;
  }

  writeJson(request, response, 404, { error: "NOT_FOUND", requestId });
  return true;
}

function handleError(
  request: IncomingMessage,
  response: ServerResponse,
  error: unknown,
  requestId: string
): void {
  if (error instanceof AuthenticationError) {
    writeJson(
      request,
      response,
      error.statusCode,
      { error: error.code, requestId },
      error.statusCode === 401
        ? { "www-authenticate": 'Bearer realm="hrb-financial-api"' }
        : {}
    );
    return;
  }
  if (error instanceof ApiInputError || error instanceof AccountingStoreError) {
    writeJson(
      request,
      response,
      error.statusCode,
      { error: error.code, requestId }
    );
    return;
  }
  process.stderr.write(`${JSON.stringify({
    event: "financial_api_request_failed",
    requestId,
    error: "INTERNAL_ERROR"
  })}\n`);
  writeJson(request, response, 500, { error: "INTERNAL_ERROR", requestId });
}

export function createFinancialApi(options: {
  readonly environment?: NodeJS.ProcessEnv;
  readonly databaseProbe?: DatabaseProbe;
  readonly authenticator?: FinancialAuthenticator;
  readonly accountingStore?: AccountingStore;
} = {}): FinancialApi {
  const config = loadRuntimeConfig(options.environment);
  const databaseProbe = options.databaseProbe ?? createDatabaseProbe(config);
  const authenticator =
    options.authenticator ?? createFinancialAuthenticator(config);
  const accountingStore =
    options.accountingStore ?? createAccountingStore(config);

  const server = createServer(async (request: IncomingMessage, response: ServerResponse) => {
    const requestId = randomUUID();
    try {
      const url = new URL(request.url ?? "/", "http:" + "//localhost");
      if (url.pathname === "/health") {
        if (request.method !== "GET" && request.method !== "HEAD") {
          methodNotAllowed(request, response, ["GET", "HEAD"]);
          return;
        }
        writeJson(request, response, 200, health(config));
        return;
      }

      if (url.pathname === "/ready") {
        if (request.method !== "GET" && request.method !== "HEAD") {
          methodNotAllowed(request, response, ["GET", "HEAD"]);
          return;
        }
        const database = await databaseProbe.check();
        const ready = database.status === "ready";
        const body: ReadinessResponse = {
          service: "hrb-financial-api",
          status: ready ? "ready" : "not_ready",
          environment: config.appEnvironment,
          checks: { configuration: "ready", database: database.status },
          externalIntegrationsEnabled: false
        };
        writeJson(request, response, ready ? 200 : 503, body);
        return;
      }

      if (url.pathname === "/v1/capabilities") {
        if (request.method !== "GET" && request.method !== "HEAD") {
          methodNotAllowed(request, response, ["GET", "HEAD"]);
          return;
        }
        const body: CapabilityResponse = {
          service: "hrb-financial-api",
          mode: "isolated",
          modules: capabilityModules,
          outboundIntegrations: "disabled",
          financialPosting: authenticator.configured
            ? "domain-controlled"
            : "prohibited",
          authenticatedAccounting: authenticator.configured
            ? "configured"
            : "locked"
        };
        writeJson(request, response, 200, body);
        return;
      }

      if (
        await handleAccountingRequest(
          request,
          response,
          url,
          requestId,
          authenticator,
          accountingStore
        )
      ) {
        return;
      }
      writeJson(request, response, 404, { error: "NOT_FOUND", requestId });
    } catch (error) {
      handleError(request, response, error, requestId);
    }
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
      const closed = await Promise.allSettled([
        databaseProbe.close(),
        accountingStore.close()
      ]);
      const failure = closed.find(
        (result): result is PromiseRejectedResult => result.status === "rejected"
      );
      if (failure !== undefined) throw failure.reason;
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
      integrations: "disabled",
      authenticatedAccounting: api.config.financialAuthPublicKeyFile
        ? "configured"
        : "locked"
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
