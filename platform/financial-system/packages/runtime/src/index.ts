import { Pool, type PoolConfig } from "pg";
import { readFileSync } from "node:fs";
import { isAbsolute } from "node:path";

export type AppEnvironment = "development" | "test" | "staging";

export interface RuntimeConfig {
  readonly appEnvironment: AppEnvironment;
  readonly host: string;
  readonly port: number;
  readonly databaseUrl?: string;
  readonly databaseHost?: string;
  readonly databasePort?: number;
  readonly databaseName?: string;
  readonly databaseUser?: string;
  readonly databasePasswordFile?: string;
  readonly databaseConnectTimeoutMs: number;
  readonly externalIntegrationsEnabled: false;
  readonly zatcaMode: "disabled";
  readonly cloudModelEnabled: false;
  readonly financialAuthPublicKeyFile?: string;
  readonly financialAuthIssuer: string;
  readonly financialAuthAudience: "hrb-financial-api";
  readonly financialAuthMaxTokenTtlSeconds: 300;
  readonly financialAuthClockSkewSeconds: 30;
}

export interface DatabaseStatus {
  readonly status: "ready" | "unconfigured" | "unavailable";
  readonly serverMajor?: string;
}

export interface DatabaseProbe {
  check(): Promise<DatabaseStatus>;
  close(): Promise<void>;
}

interface RuntimeConfigOptions {
  readonly portVariable?: string;
  readonly defaultPort?: number;
}

function parsePort(raw: string | undefined, fallback: number): number {
  const value = raw === undefined || raw === "" ? fallback : Number(raw);
  if (!Number.isInteger(value) || value < 1 || value > 65_535) {
    throw new Error("INVALID_HTTP_PORT");
  }
  return value;
}

function parsePositiveInteger(raw: string | undefined, fallback: number): number {
  const value = raw === undefined || raw === "" ? fallback : Number(raw);
  if (!Number.isInteger(value) || value < 1) throw new Error("INVALID_TIMEOUT");
  return value;
}

function requireDisabled(name: string, value: string | undefined): void {
  if (value !== undefined && !["", "0", "false", "disabled"].includes(value.toLowerCase())) {
    throw new Error(`${name}_MUST_REMAIN_DISABLED`);
  }
}

export function loadRuntimeConfig(
  environment: NodeJS.ProcessEnv = process.env,
  options: RuntimeConfigOptions = {}
): RuntimeConfig {
  const appEnvironment = environment.APP_ENV ?? "development";
  if (!["development", "test", "staging"].includes(appEnvironment)) {
    throw new Error("PRODUCTION_RUNTIME_NOT_APPROVED");
  }

  requireDisabled("EXTERNAL_INTEGRATIONS_ENABLED", environment.EXTERNAL_INTEGRATIONS_ENABLED);
  requireDisabled("HRB_TRUST_ZATCA", environment.HRB_TRUST_ZATCA);
  requireDisabled("HRB_ZATCA_MODE", environment.HRB_ZATCA_MODE);
  requireDisabled("HRB_ENABLE_CLOUD_MODEL", environment.HRB_ENABLE_CLOUD_MODEL);

  const databaseUrl = environment.DATABASE_URL?.trim();
  if (databaseUrl !== undefined && databaseUrl !== "") {
    const parsed = new URL(databaseUrl);
    if (parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") {
      throw new Error("POSTGRESQL_DATABASE_URL_REQUIRED");
    }
  }

  const databasePasswordFile = environment.DATABASE_PASSWORD_FILE?.trim();
  const databaseHost = environment.DATABASE_HOST?.trim();
  const databaseName = environment.DATABASE_NAME?.trim();
  const databaseUser = environment.DATABASE_USER?.trim();
  const componentDatabaseConfigured = [
    databasePasswordFile,
    databaseHost,
    databaseName,
    databaseUser,
    environment.DATABASE_PORT?.trim()
  ].some((value) => value !== undefined && value !== "");
  if (databaseUrl && componentDatabaseConfigured) {
    throw new Error("AMBIGUOUS_DATABASE_CONFIGURATION");
  }
  if (componentDatabaseConfigured && [
    databasePasswordFile,
    databaseHost,
    databaseName,
    databaseUser,
    environment.DATABASE_PORT?.trim()
  ].some((value) => value === undefined || value === "")) {
    throw new Error("INCOMPLETE_DATABASE_CONFIGURATION");
  }

  const financialAuthPublicKeyFile =
    environment.FINANCIAL_AUTH_PUBLIC_KEY_FILE?.trim();
  if (
    financialAuthPublicKeyFile !== undefined
    && financialAuthPublicKeyFile !== ""
    && !isAbsolute(financialAuthPublicKeyFile)
  ) {
    throw new Error("FINANCIAL_AUTH_PUBLIC_KEY_FILE_MUST_BE_ABSOLUTE");
  }
  const financialAuthIssuer =
    environment.FINANCIAL_AUTH_ISSUER?.trim() || "hrb-financial-auth";
  if (financialAuthIssuer.length > 128) {
    throw new Error("FINANCIAL_AUTH_ISSUER_INVALID");
  }

  return {
    appEnvironment: appEnvironment as AppEnvironment,
    host: environment.HTTP_HOST?.trim() || "127.0.0.1",
    port: parsePort(
      environment[options.portVariable ?? "HTTP_PORT"],
      options.defaultPort ?? 3000
    ),
    ...(databaseUrl ? { databaseUrl } : {}),
    ...(componentDatabaseConfigured ? {
      databaseHost: databaseHost!,
      databasePort: parsePort(environment.DATABASE_PORT, 5432),
      databaseName: databaseName!,
      databaseUser: databaseUser!,
      databasePasswordFile: databasePasswordFile!
    } : {}),
    databaseConnectTimeoutMs: parsePositiveInteger(
      environment.DATABASE_CONNECT_TIMEOUT_MS,
      2_000
    ),
    externalIntegrationsEnabled: false,
    zatcaMode: "disabled",
    cloudModelEnabled: false,
    ...(financialAuthPublicKeyFile ? { financialAuthPublicKeyFile } : {}),
    financialAuthIssuer,
    financialAuthAudience: "hrb-financial-api",
    financialAuthMaxTokenTtlSeconds: 300,
    financialAuthClockSkewSeconds: 30
  };
}

export function createDatabasePool(
  config: RuntimeConfig,
  applicationName = "hrb-financial-runtime"
): Pool | undefined {
  if (config.databaseUrl === undefined && config.databasePasswordFile === undefined) {
    return undefined;
  }

  const poolConfiguration: PoolConfig = {
    connectionTimeoutMillis: config.databaseConnectTimeoutMs,
    idleTimeoutMillis: 10_000,
    max: 4,
    application_name: applicationName
  };
  if (config.databaseUrl !== undefined) {
    poolConfiguration.connectionString = config.databaseUrl;
  } else {
    poolConfiguration.host = config.databaseHost;
    poolConfiguration.port = config.databasePort;
    poolConfiguration.database = config.databaseName;
    poolConfiguration.user = config.databaseUser;
    poolConfiguration["password"] = readFileSync(
      config.databasePasswordFile!,
      "utf8"
    ).trim();
  }
  const pool = new Pool(poolConfiguration);
  pool.on("error", () => {
    // Runtime errors are surfaced only through closed readiness or command responses.
  });
  return pool;
}

export function createDatabaseProbe(config: RuntimeConfig): DatabaseProbe {
  if (config.databaseUrl === undefined && config.databasePasswordFile === undefined) {
    return {
      async check() {
        return { status: "unconfigured" };
      },
      async close() {}
    };
  }

  let pool: Pool;
  try {
    pool = createDatabasePool(config, "hrb-financial-readiness")!;
  } catch {
    return {
      async check() { return { status: "unavailable" }; },
      async close() {}
    };
  }

  return {
    async check() {
      try {
        const result = await pool.query<{ server_version: string }>(
          "SELECT current_setting('server_version') AS server_version"
        );
        const version = result.rows[0]?.server_version;
        if (version === undefined) return { status: "unavailable" };
        const serverMajor = version.split(".")[0];
        if (serverMajor === undefined || serverMajor === "") return { status: "unavailable" };
        if (!["15", "16", "17"].includes(serverMajor)) return { status: "unavailable" };
        return { status: "ready", serverMajor };
      } catch {
        return { status: "unavailable" };
      }
    },
    async close() {
      await pool.end();
    }
  };
}

export function jsonHeaders(): Readonly<Record<string, string>> {
  return {
    "cache-control": "no-store",
    "content-type": "application/json; charset=utf-8",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer"
  };
}
