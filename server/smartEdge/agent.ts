#!/usr/bin/env node
/**
 * HRB Smart Edge — customer-controlled local acquisition agent.
 *
 * The agent runs beside the existing business system. It never uploads database
 * credentials, connection strings, export paths or plaintext local queue files.
 * It sends only encrypted HTTPS requests to the registered HRB endpoint and the
 * server accepts data only after explicit owner approval.
 */
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  sign as signPayload,
} from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import pg from "pg";

const { Client } = pg;
import {
  isReadOnlySql,
  stableJson,
  type SmartEdgeBatch,
  type SmartEdgeRecord,
} from "./contracts";

type SourceBase = {
  kind: "EXPORT_FOLDER" | "NVR_EXPORT" | "POSTGRESQL_READ_ONLY";
  sourceFingerprint: string;
  entityType?: string;
  externalIdField?: string;
  updatedAtField?: string;
};

type ExportFolderSource = SourceBase & {
  kind: "EXPORT_FOLDER" | "NVR_EXPORT";
  directory: string;
  extensions?: string[];
};

type PostgresSource = SourceBase & {
  kind: "POSTGRESQL_READ_ONLY";
  connectionUrl: string;
  schema?: string;
  table: string;
  idColumn: string;
  updatedAtColumn?: string;
  limit?: number;
};

type AgentConfig = {
  apiBaseUrl: string;
  edgeId: string;
  edgeCredential: string;
  devicePrivateKeyPath: string;
  sectorCode: SmartEdgeBatch["sectorCode"];
  queuePath: string;
  pollSeconds?: number;
  source: ExportFolderSource | PostgresSource;
};

type PendingBatch = SmartEdgeBatch;
type FileSnapshot = { fingerprint: string; modifiedMs: number; bytes: number };
type QueueState = {
  version: 1;
  nextSequence: number;
  pending: PendingBatch[];
  fileSnapshots: Record<string, FileSnapshot>;
  sourceCursor: string | null;
};

type PostgresCursor = { v: 2; updatedAt: string | null; id: string };
type EncryptedFile = {
  version: 1;
  iv: string;
  tag: string;
  ciphertext: string;
};
type Discovery = {
  kind: string;
  sourceFingerprint: string;
  fields: string[];
  samples: number;
  notes: string[];
};

const MAX_FILE_BYTES = 50 * 1024 * 1024;
const DEFAULT_POLL_SECONDS = 30;

function usage(): never {
  console.error(
    "Usage: hrb-smart-edge <discover|validate|once|run> --config <path>",
  );
  process.exit(64);
}

function parseArgs(argv: string[]) {
  const command = argv[2];
  const configIndex = argv.indexOf("--config");
  const configPath = configIndex >= 0 ? argv[configIndex + 1] : undefined;
  if (
    !command ||
    !configPath ||
    !["discover", "validate", "once", "run"].includes(command)
  )
    usage();
  return {
    command: command as "discover" | "validate" | "once" | "run",
    configPath: path.resolve(configPath),
  };
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim())
    throw new Error(`CONFIG_${field}_REQUIRED`);
  return value.trim();
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function requireIdentifier(value: string, field: string) {
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,62}$/.test(value))
    throw new Error(`CONFIG_${field}_INVALID_IDENTIFIER`);
  return value;
}

function quoteIdentifier(value: string) {
  return `"${requireIdentifier(value, "SQL").replaceAll('"', '""')}"`;
}

async function loadConfig(configPath: string): Promise<AgentConfig> {
  const raw = JSON.parse(await fs.readFile(configPath, "utf8")) as Record<
    string,
    unknown
  >;
  const source = raw.source as Record<string, unknown> | undefined;
  if (!source || typeof source !== "object")
    throw new Error("CONFIG_source_REQUIRED");
  const apiBaseUrl = new URL(requireString(raw.apiBaseUrl, "apiBaseUrl"));
  if (apiBaseUrl.protocol !== "https:" && apiBaseUrl.hostname !== "localhost")
    throw new Error("CONFIG_apiBaseUrl_REQUIRES_HTTPS");
  const edgeId = requireString(raw.edgeId, "edgeId");
  if (!isUuid(edgeId)) throw new Error("CONFIG_edgeId_INVALID");
  const edgeCredential = requireString(raw.edgeCredential, "edgeCredential");
  const devicePrivateKeyPath = path.resolve(
    requireString(raw.devicePrivateKeyPath, "devicePrivateKeyPath"),
  );
  const sectorCode = requireString(
    raw.sectorCode,
    "sectorCode",
  ) as AgentConfig["sectorCode"];
  if (
    ![
      "SPARE_PARTS",
      "GROCERY",
      "LOGISTICS",
      "MANUFACTURING",
      "AGRICULTURE",
    ].includes(sectorCode)
  )
    throw new Error("CONFIG_sectorCode_INVALID");
  const queuePath = path.resolve(requireString(raw.queuePath, "queuePath"));
  const sourceFingerprint = requireString(
    source.sourceFingerprint,
    "source.sourceFingerprint",
  ).toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(sourceFingerprint))
    throw new Error("CONFIG_sourceFingerprint_INVALID");
  const base = {
    sourceFingerprint,
    entityType:
      typeof source.entityType === "string"
        ? source.entityType.trim()
        : undefined,
    externalIdField:
      typeof source.externalIdField === "string"
        ? source.externalIdField.trim()
        : undefined,
    updatedAtField:
      typeof source.updatedAtField === "string"
        ? source.updatedAtField.trim()
        : undefined,
  };
  const common = {
    apiBaseUrl: apiBaseUrl.toString().replace(/\/$/, ""),
    edgeId,
    edgeCredential,
    devicePrivateKeyPath,
    sectorCode,
    queuePath,
    pollSeconds: Number(raw.pollSeconds ?? DEFAULT_POLL_SECONDS),
  };
  if (source.kind === "EXPORT_FOLDER" || source.kind === "NVR_EXPORT") {
    return {
      ...common,
      source: {
        ...base,
        kind: source.kind,
        directory: path.resolve(
          requireString(source.directory, "source.directory"),
        ),
        extensions: Array.isArray(source.extensions)
          ? source.extensions
              .filter((x): x is string => typeof x === "string")
              .map((x) => x.toLowerCase())
          : undefined,
      },
    };
  }
  if (source.kind === "POSTGRESQL_READ_ONLY") {
    const table = requireIdentifier(
      requireString(source.table, "source.table"),
      "source.table",
    );
    const idColumn = requireIdentifier(
      requireString(source.idColumn, "source.idColumn"),
      "source.idColumn",
    );
    const updatedAtColumn =
      typeof source.updatedAtColumn === "string"
        ? requireIdentifier(source.updatedAtColumn, "source.updatedAtColumn")
        : undefined;
    return {
      ...common,
      source: {
        ...base,
        kind: "POSTGRESQL_READ_ONLY",
        connectionUrl: requireString(
          source.connectionUrl,
          "source.connectionUrl",
        ),
        schema:
          typeof source.schema === "string"
            ? requireIdentifier(source.schema, "source.schema")
            : "public",
        table,
        idColumn,
        updatedAtColumn,
        limit: Math.min(Math.max(Number(source.limit ?? 500), 1), 1000),
      },
    };
  }
  throw new Error("CONFIG_source.kind_INVALID");
}

function localKey(): Buffer {
  const encoded = process.env.HRB_EDGE_LOCAL_KEY;
  if (!encoded) throw new Error("HRB_EDGE_LOCAL_KEY_REQUIRED");
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32)
    throw new Error("HRB_EDGE_LOCAL_KEY_MUST_BE_32_BYTES_BASE64");
  return key;
}

function encrypt(value: unknown, key: Buffer): EncryptedFile {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf8"),
    cipher.final(),
  ]);
  return {
    version: 1,
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    ciphertext: ciphertext.toString("base64"),
  };
}

function decrypt(file: EncryptedFile, key: Buffer): unknown {
  if (file.version !== 1) throw new Error("QUEUE_VERSION_UNSUPPORTED");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(file.iv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(file.tag, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(file.ciphertext, "base64")),
    decipher.final(),
  ]);
  return JSON.parse(plaintext.toString("utf8"));
}

async function assertPrivateFile(filePath: string) {
  if (process.platform === "win32") return;
  try {
    const mode = (await fs.stat(filePath)).mode & 0o777;
    if ((mode & 0o077) !== 0)
      throw new Error("EDGE_CONFIG_PERMISSIONS_REQUIRE_0600");
  } catch (error: any) {
    if (error?.code !== "ENOENT") throw error;
  }
}

async function loadDevicePrivateKey(privateKeyPath: string) {
  await assertPrivateFile(privateKeyPath);
  const pem = await fs.readFile(privateKeyPath, "utf8");
  if (!pem.includes("BEGIN PRIVATE KEY"))
    throw new Error("EDGE_DEVICE_PRIVATE_KEY_INVALID");
  return pem;
}

async function loadQueue(queuePath: string, key: Buffer): Promise<QueueState> {
  try {
    const parsed = JSON.parse(
      await fs.readFile(queuePath, "utf8"),
    ) as EncryptedFile;
    const state = decrypt(parsed, key) as QueueState;
    if (state.version !== 1 || !Array.isArray(state.pending))
      throw new Error("QUEUE_INVALID");
    return state;
  } catch (error: any) {
    if (error?.code === "ENOENT")
      return {
        version: 1,
        nextSequence: 1,
        pending: [],
        fileSnapshots: {},
        sourceCursor: null,
      };
    throw error;
  }
}

async function saveQueue(queuePath: string, state: QueueState, key: Buffer) {
  await fs.mkdir(path.dirname(queuePath), { recursive: true, mode: 0o700 });
  const temporary = `${queuePath}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  await fs.writeFile(temporary, JSON.stringify(encrypt(state, key)), {
    mode: 0o600,
  });
  await fs.rename(temporary, queuePath);
}

function parseCsv(content: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < content.length; index += 1) {
    const char = content[index]!;
    if (char === '"') {
      if (quoted && content[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(cell);
      cell = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && content[index + 1] === "\n") index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const headers = (rows.shift() ?? []).map(
    (header, index) => header.trim() || `column_${index + 1}`,
  );
  return rows
    .filter((columns) => columns.some((column) => column.trim()))
    .map((columns) =>
      Object.fromEntries(
        headers.map((header, index) => [header, columns[index] ?? ""]),
      ),
    );
}

function recordsFromPayload(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload))
    return payload.filter(
      (row): row is Record<string, unknown> =>
        Boolean(row) && typeof row === "object" && !Array.isArray(row),
    );
  if (payload && typeof payload === "object") {
    const candidate = (payload as Record<string, unknown>).records;
    if (Array.isArray(candidate))
      return candidate.filter(
        (row): row is Record<string, unknown> =>
          Boolean(row) && typeof row === "object" && !Array.isArray(row),
      );
  }
  return [];
}

function inferEntityType(fields: string[], requested?: string): string {
  if (requested) return requested;
  const normalized = new Set(
    fields.map((field) => field.toLowerCase().replace(/[^a-z0-9]/g, "")),
  );
  if (
    normalized.has("barcode") &&
    (normalized.has("expirydate") || normalized.has("expiry"))
  )
    return "GROCERY_ITEM";
  if (
    (normalized.has("sku") || normalized.has("partnumber")) &&
    (normalized.has("quantity") || normalized.has("stock"))
  )
    return "SPARE_PART";
  if (normalized.has("trackingnumber") || normalized.has("shipmentid"))
    return "SHIPMENT";
  return "UNCLASSIFIED";
}

function externalId(
  record: Record<string, unknown>,
  source: SourceBase,
  fallback: string,
) {
  const preferred = source.externalIdField
    ? record[source.externalIdField]
    : (record.id ?? record.sku ?? record.barcode ?? record.code);
  if (typeof preferred === "string" || typeof preferred === "number")
    return String(preferred).trim() || fallback;
  return fallback;
}

function cursorScalar(value: unknown, field: string): string {
  if (value instanceof Date) return value.toISOString();
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "bigint"
  ) {
    const result = String(value);
    if (result.length > 0) return result;
  }
  throw new Error(`POSTGRES_CURSOR_${field}_INVALID`);
}

function encodePostgresCursor(updatedAt: unknown, id: unknown): string {
  const cursor: PostgresCursor = {
    v: 2,
    updatedAt:
      updatedAt === undefined || updatedAt === null
        ? null
        : cursorScalar(updatedAt, "UPDATED_AT"),
    id: cursorScalar(id, "ID"),
  };
  return JSON.stringify(cursor);
}

function decodePostgresCursor(value: string | null): PostgresCursor | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Partial<PostgresCursor>;
    if (
      parsed.v !== 2 ||
      typeof parsed.id !== "string" ||
      !parsed.id ||
      !(parsed.updatedAt === null || typeof parsed.updatedAt === "string")
    ) {
      throw new Error("POSTGRES_CURSOR_VERSION_INVALID");
    }
    return { v: 2, id: parsed.id, updatedAt: parsed.updatedAt };
  } catch {
    // Never reinterpret the old single-value cursor: doing so could skip rows
    // sharing a timestamp or replay the first page forever. Operator resets the
    // local queue before first production activation of this v2 agent.
    throw new Error("POSTGRES_CURSOR_V2_RESET_REQUIRED");
  }
}

async function collectExportRecords(
  source: ExportFolderSource,
  state: QueueState,
): Promise<{ records: SmartEdgeRecord[]; discoveries: Discovery[] }> {
  const extensions = new Set(
    (source.extensions ?? [".csv", ".json"]).map((extension) =>
      extension.startsWith(".")
        ? extension.toLowerCase()
        : `.${extension.toLowerCase()}`,
    ),
  );
  const entries = await fs.readdir(source.directory, { withFileTypes: true });
  const records: SmartEdgeRecord[] = [];
  const discoveries: Discovery[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isFile()) continue;
    const extension = path.extname(entry.name).toLowerCase();
    if (!extensions.has(extension)) continue;
    const fullPath = path.join(source.directory, entry.name);
    const stat = await fs.stat(fullPath);
    if (stat.size > MAX_FILE_BYTES)
      throw new Error(`EXPORT_FILE_TOO_LARGE:${entry.name}`);
    const content = await fs.readFile(fullPath, "utf8");
    const fingerprint = createHash("sha256")
      .update(content, "utf8")
      .digest("hex");
    const snapshot = state.fileSnapshots[fullPath];
    if (snapshot?.fingerprint === fingerprint) continue;
    const rows =
      extension === ".csv"
        ? parseCsv(content)
        : recordsFromPayload(JSON.parse(content));
    const fields = Array.from(
      new Set(rows.flatMap((row) => Object.keys(row))),
    ).sort();
    discoveries.push({
      kind: extension === ".csv" ? "CSV_EXPORT" : "JSON_EXPORT",
      sourceFingerprint: fingerprint,
      fields,
      samples: Math.min(rows.length, 20),
      notes: [entry.name],
    });
    const entityType = inferEntityType(fields, source.entityType);
    rows.forEach((row, index) =>
      records.push({
        externalId: externalId(
          row,
          source,
          `${entry.name}:${index + 1}:${fingerprint.slice(0, 12)}`,
        ),
        entityType,
        rawPayload: row,
        sourceCursor: `${entry.name}:${fingerprint}:${index + 1}`,
      }),
    );
    state.fileSnapshots[fullPath] = {
      fingerprint,
      modifiedMs: stat.mtimeMs,
      bytes: stat.size,
    };
  }
  return { records, discoveries };
}

async function discoverPostgres(source: PostgresSource): Promise<Discovery> {
  const client = new Client({
    connectionString: source.connectionUrl,
    application_name: "hrb-smart-edge-discovery",
  });
  try {
    await client.connect();
    await client.query("BEGIN READ ONLY");
    const result = await client.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2 ORDER BY ordinal_position",
      [source.schema ?? "public", source.table],
    );
    await client.query("ROLLBACK");
    return {
      kind: "POSTGRESQL_READ_ONLY",
      sourceFingerprint: source.sourceFingerprint,
      fields: result.rows.map((row) => row.column_name),
      samples: 0,
      notes: [`${source.schema ?? "public"}.${source.table}`],
    };
  } finally {
    await client.end().catch(() => undefined);
  }
}

async function collectPostgresRecords(
  source: PostgresSource,
  state: QueueState,
): Promise<{ records: SmartEdgeRecord[]; discoveries: Discovery[] }> {
  if (source.updatedAtField && !source.updatedAtColumn)
    throw new Error("CONFIG_POSTGRES_UPDATED_CURSOR_INCOMPLETE");
  const client = new Client({
    connectionString: source.connectionUrl,
    application_name: "hrb-smart-edge-read-only",
  });
  try {
    await client.connect();
    await client.query("BEGIN READ ONLY");
    const table = `${quoteIdentifier(source.schema ?? "public")}.${quoteIdentifier(source.table)}`;
    const idColumn = quoteIdentifier(source.idColumn);
    const cursorColumn = source.updatedAtColumn
      ? quoteIdentifier(source.updatedAtColumn)
      : null;
    const cursor = decodePostgresCursor(state.sourceCursor);
    let query = `SELECT * FROM ${table}`;
    const values: unknown[] = [];
    if (cursorColumn && cursor) {
      if (cursor.updatedAt === null)
        throw new Error("POSTGRES_CURSOR_UPDATED_AT_REQUIRED");
      query += ` WHERE (${cursorColumn} > $1 OR (${cursorColumn} = $1 AND ${idColumn} > $2))`;
      values.push(cursor.updatedAt, cursor.id);
    } else if (!cursorColumn && cursor) {
      query += ` WHERE ${idColumn} > $1`;
      values.push(cursor.id);
    }
    if (cursorColumn) query += ` ORDER BY ${cursorColumn} ASC, ${idColumn} ASC`;
    else query += ` ORDER BY ${idColumn} ASC`;
    query += ` LIMIT $${values.length + 1}`;
    values.push(source.limit ?? 500);
    if (!isReadOnlySql(query) || query.includes(";"))
      throw new Error("POSTGRES_QUERY_NOT_READ_ONLY");
    const result = await client.query<Record<string, unknown>>(query, values);
    await client.query("ROLLBACK");
    const fields = result.fields.map((field) => field.name);
    const entityType = inferEntityType(fields, source.entityType);
    const records = result.rows.map((row) => {
      const rawId = row[source.idColumn];
      const rawOccurredAt = source.updatedAtColumn
        ? row[source.updatedAtColumn]
        : undefined;
      const occurredAt =
        rawOccurredAt instanceof Date
          ? rawOccurredAt.toISOString()
          : typeof rawOccurredAt === "string" &&
              !Number.isNaN(Date.parse(rawOccurredAt))
            ? new Date(rawOccurredAt).toISOString()
            : undefined;
      return {
        externalId: externalId(
          row,
          source,
          `${source.table}:${cursorScalar(rawId, "ID")}`,
        ),
        entityType,
        rawPayload: row,
        occurredAt,
        sourceCursor: encodePostgresCursor(rawOccurredAt, rawId),
      };
    });
    return {
      records,
      discoveries: [
        {
          kind: "POSTGRESQL_READ_ONLY",
          sourceFingerprint: source.sourceFingerprint,
          fields,
          samples: Math.min(records.length, 20),
          notes: [`${source.schema ?? "public"}.${source.table}`],
        },
      ],
    };
  } finally {
    await client.end().catch(() => undefined);
  }
}

async function collect(config: AgentConfig, state: QueueState) {
  return config.source.kind === "EXPORT_FOLDER" || config.source.kind === "NVR_EXPORT"
    ? collectExportRecords(config.source, state)
    : collectPostgresRecords(config.source, state);
}

async function edgeFetch(
  config: AgentConfig,
  devicePrivateKey: string,
  pathName: string,
  body: unknown,
  method: "GET" | "POST" = "GET",
) {
  const timestamp = Date.now().toString();
  const signed = `${method}\n${pathName}\n${timestamp}\n${stableJson(body ?? null)}`;
  const signature = signPayload(
    null,
    Buffer.from(signed),
    devicePrivateKey,
  ).toString("base64url");
  const response = await fetch(`${config.apiBaseUrl}${pathName}`, {
    method,
    headers: {
      "content-type": "application/json",
      "x-hrb-edge-key": config.edgeCredential,
      "x-hrb-edge-timestamp": timestamp,
      "x-hrb-edge-signature": signature,
    },
    body: method === "POST" ? JSON.stringify(body) : undefined,
  });
  const responseBody = await response.json().catch(() => ({}));
  return { response, body: responseBody } as const;
}

async function flush(
  config: AgentConfig,
  state: QueueState,
  key: Buffer,
  devicePrivateKey: string,
) {
  while (state.pending.length > 0) {
    const batch = state.pending[0]!;
    const { response, body } = await edgeFetch(
      config,
      devicePrivateKey,
      "/api/smart-edge/batches",
      batch,
      "POST",
    );
    if (!response.ok) {
      if (
        response.status === 401 ||
        response.status === 403 ||
        response.status === 412
      )
        throw new Error(
          `REMOTE_AUTH_OR_ADMISSION:${body.error ?? response.status}`,
        );
      if (response.status === 409)
        throw new Error(
          `REMOTE_SEQUENCE_OR_QUARANTINE:${body.error ?? response.status}`,
        );
      throw new Error(`REMOTE_RETRY_LATER:${response.status}`);
    }
    state.pending.shift();
    state.nextSequence = Math.max(state.nextSequence, batch.sequence + 1);
    await saveQueue(config.queuePath, state, key);
  }
}

async function runOnce(
  config: AgentConfig,
  state: QueueState,
  key: Buffer,
  devicePrivateKey: string,
) {
  const status = await edgeFetch(
    config,
    devicePrivateKey,
    `/api/smart-edge/status/${config.edgeId}`,
    null,
  );
  if (!status.response.ok)
    throw new Error(
      `EDGE_STATUS_UNAVAILABLE:${status.body.error ?? status.response.status}`,
    );
  if (status.body.connectionState !== "APPROVED")
    throw new Error(`EDGE_NOT_APPROVED:${status.body.connectionState}`);
  if (
    Number(status.body.expectedNextSequence) !== state.nextSequence &&
    state.pending.length === 0
  ) {
    throw new Error(
      "EDGE_LOCAL_SEQUENCE_DRIFT_REQUIRES_OPERATOR_RECONCILIATION",
    );
  }
  await flush(config, state, key, devicePrivateKey);
  const { records } = await collect(config, state);
  if (records.length === 0) {
    await saveQueue(config.queuePath, state, key);
    return { collected: 0, queued: state.pending.length };
  }
  for (let start = 0; start < records.length; start += 1000) {
    const slice = records.slice(start, start + 1000);
    const last = slice.at(-1)!;
    const checkpoint = {
      sourceCursor: last.sourceCursor,
      observedAt: new Date().toISOString(),
    };
    state.pending.push({
      edgeId: config.edgeId,
      sectorCode: config.sectorCode,
      sourceFingerprint: config.source.sourceFingerprint,
      sequence: state.nextSequence,
      checkpoint,
      records: slice,
    });
    state.nextSequence += 1;
    state.sourceCursor = last.sourceCursor;
  }
  await saveQueue(config.queuePath, state, key);
  await flush(config, state, key, devicePrivateKey);
  return { collected: records.length, queued: state.pending.length };
}

async function main() {
  const { command, configPath } = parseArgs(process.argv);
  await assertPrivateFile(configPath);
  const config = await loadConfig(configPath);
  const key = localKey();
  const devicePrivateKey = await loadDevicePrivateKey(
    config.devicePrivateKeyPath,
  );
  const state = await loadQueue(config.queuePath, key);
  if (command === "validate") {
    console.log(
      JSON.stringify({
        valid: true,
        edgeId: config.edgeId,
        sourceKind: config.source.kind,
        sectorCode: config.sectorCode,
      }),
    );
    return;
  }
  if (command === "discover") {
    const result =
      (config.source.kind === "EXPORT_FOLDER" || config.source.kind === "NVR_EXPORT")
        ? await collectExportRecords(config.source, state)
        : { records: [], discoveries: [await discoverPostgres(config.source)] };
    console.log(JSON.stringify({ discoveries: result.discoveries }, null, 2));
    return;
  }
  if (command === "once") {
    console.log(
      JSON.stringify(await runOnce(config, state, key, devicePrivateKey)),
    );
    return;
  }
  const seconds = Math.max(
    5,
    Math.min(3600, config.pollSeconds || DEFAULT_POLL_SECONDS),
  );
  for (;;) {
    try {
      console.log(
        JSON.stringify({
          at: new Date().toISOString(),
          ...(await runOnce(config, state, key, devicePrivateKey)),
        }),
      );
    } catch {
      console.error(
        JSON.stringify({
          at: new Date().toISOString(),
          error: "EDGE_RUN_FAILED",
          detail: "REDACTED",
        }),
      );
    }
    await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
  }
}

main().catch(() => {
  console.error("EDGE_STARTUP_FAILED detail=REDACTED");
  process.exitCode = 1;
});
