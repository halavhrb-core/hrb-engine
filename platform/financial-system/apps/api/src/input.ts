import { createHash } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { JournalDraftCommand } from "@hrb/contracts";
import type {
  GeneralLedgerQuery,
  IdempotencyRequest,
  JournalLifecycleAction,
  ReportRange
} from "./accounting.js";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const idempotencyPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{15,127}$/;
const jsonContentTypePattern =
  /^\s*application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?\s*$/i;
const maximumMinorUnits = 9_223_372_036_854_775_807n;
const maximumReportRangeDays = 366;
const millisecondsPerDay = 86_400_000;

export class ApiInputError extends Error {
  constructor(
    readonly code:
      | "CONTENT_TYPE_REQUIRED"
      | "REQUEST_BODY_TOO_LARGE"
      | "INVALID_JSON"
      | "INVALID_REQUEST"
      | "IDEMPOTENCY_KEY_REQUIRED"
      | "INVALID_REPORT_RANGE",
    readonly statusCode: 400 | 413 | 415
  ) {
    super(code);
    this.name = "ApiInputError";
  }
}

interface BodyResult {
  readonly value: unknown;
  readonly requestHash: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireExactKeys(
  value: Record<string, unknown>,
  required: readonly string[],
  optional: readonly string[] = []
): void {
  const allowed = new Set([...required, ...optional]);
  const keys = Object.keys(value);
  if (
    required.some((key) => !Object.hasOwn(value, key))
    || keys.some((key) => !allowed.has(key))
  ) {
    throw new ApiInputError("INVALID_REQUEST", 400);
  }
}

function requireString(
  value: unknown,
  minimum: number,
  maximum: number
): string {
  if (typeof value !== "string") {
    throw new ApiInputError("INVALID_REQUEST", 400);
  }
  const trimmed = value.trim();
  if (trimmed.length < minimum || trimmed.length > maximum) {
    throw new ApiInputError("INVALID_REQUEST", 400);
  }
  return trimmed;
}

export function requireUuid(value: unknown): string {
  if (typeof value !== "string" || !uuidPattern.test(value)) {
    throw new ApiInputError("INVALID_REQUEST", 400);
  }
  return value.toLowerCase();
}

function requireDate(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ApiInputError("INVALID_REQUEST", 400);
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.valueOf()) || date.toISOString().slice(0, 10) !== value) {
    throw new ApiInputError("INVALID_REQUEST", 400);
  }
  return value;
}

function requireMinorUnits(value: unknown): string {
  if (typeof value !== "string" || !/^(?:0|[1-9]\d{0,18})$/.test(value)) {
    throw new ApiInputError("INVALID_REQUEST", 400);
  }
  if (BigInt(value) > maximumMinorUnits) {
    throw new ApiInputError("INVALID_REQUEST", 400);
  }
  return value;
}

async function readJsonBody(request: IncomingMessage): Promise<BodyResult> {
  const contentType = request.headers["content-type"];
  if (typeof contentType !== "string" || !jsonContentTypePattern.test(contentType)) {
    throw new ApiInputError("CONTENT_TYPE_REQUIRED", 415);
  }
  const declaredLength = request.headers["content-length"];
  if (
    typeof declaredLength === "string"
    && Number.isFinite(Number(declaredLength))
    && Number(declaredLength) > 65_536
  ) {
    throw new ApiInputError("REQUEST_BODY_TOO_LARGE", 413);
  }
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    length += buffer.length;
    if (length > 65_536) {
      throw new ApiInputError("REQUEST_BODY_TOO_LARGE", 413);
    }
    chunks.push(buffer);
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  let value: unknown;
  try {
    value = JSON.parse(raw) as unknown;
  } catch {
    throw new ApiInputError("INVALID_JSON", 400);
  }
  return {
    value,
    requestHash: createHash("sha256")
      .update(request.method ?? "", "utf8")
      .update("\n", "utf8")
      .update(request.url ?? "", "utf8")
      .update("\n", "utf8")
      .update(raw, "utf8")
      .digest("hex")
  };
}

export function readIdempotency(request: IncomingMessage, requestHash: string): IdempotencyRequest {
  const key = request.headers["idempotency-key"];
  if (typeof key !== "string" || !idempotencyPattern.test(key)) {
    throw new ApiInputError("IDEMPOTENCY_KEY_REQUIRED", 400);
  }
  return { key, requestHash };
}

export async function parseJournalDraftRequest(
  request: IncomingMessage
): Promise<{ readonly command: JournalDraftCommand; readonly idempotency: IdempotencyRequest }> {
  const body = await readJsonBody(request);
  if (!isRecord(body.value)) throw new ApiInputError("INVALID_REQUEST", 400);
  requireExactKeys(
    body.value,
    ["periodId", "occurredOn", "description", "source", "lines"]
  );
  const sourceValue = body.value["source"];
  if (!isRecord(sourceValue)) throw new ApiInputError("INVALID_REQUEST", 400);
  const sourceKind = sourceValue["kind"];
  let source: JournalDraftCommand["source"];
  if (sourceKind === "document") {
    requireExactKeys(sourceValue, ["kind", "evidenceId", "sourceReference"]);
    source = {
      kind: "document",
      evidenceId: requireUuid(sourceValue["evidenceId"]),
      sourceReference: requireString(sourceValue["sourceReference"], 1, 256)
    };
  } else if (sourceKind === "manual" || sourceKind === "adjustment") {
    requireExactKeys(sourceValue, ["kind", "reason"]);
    source = {
      kind: sourceKind,
      reason: requireString(sourceValue["reason"], 3, 1_000)
    };
  } else {
    throw new ApiInputError("INVALID_REQUEST", 400);
  }

  const lineValues = body.value["lines"];
  if (!Array.isArray(lineValues) || lineValues.length < 2 || lineValues.length > 1_000) {
    throw new ApiInputError("INVALID_REQUEST", 400);
  }
  const lines = lineValues.map((lineValue) => {
    if (!isRecord(lineValue)) throw new ApiInputError("INVALID_REQUEST", 400);
    requireExactKeys(
      lineValue,
      ["accountId", "debitMinor", "creditMinor", "currency"],
      ["costCenterId"]
    );
    const currency = requireString(lineValue["currency"], 3, 3);
    if (!/^[A-Z]{3}$/.test(currency)) {
      throw new ApiInputError("INVALID_REQUEST", 400);
    }
    return {
      accountId: requireUuid(lineValue["accountId"]),
      debitMinor: requireMinorUnits(lineValue["debitMinor"]),
      creditMinor: requireMinorUnits(lineValue["creditMinor"]),
      currency,
      ...(lineValue["costCenterId"] !== undefined
        ? { costCenterId: requireUuid(lineValue["costCenterId"]) }
        : {})
    };
  });
  const command: JournalDraftCommand = {
    periodId: requireUuid(body.value["periodId"]),
    occurredOn: requireDate(body.value["occurredOn"]),
    description: requireString(body.value["description"], 1, 500),
    source,
    lines
  };
  return {
    command,
    idempotency: readIdempotency(request, body.requestHash)
  };
}

export async function parseLifecycleRequest(
  request: IncomingMessage,
  action: JournalLifecycleAction
): Promise<{ readonly reason?: string; readonly idempotency: IdempotencyRequest }> {
  const body = await readJsonBody(request);
  if (!isRecord(body.value)) throw new ApiInputError("INVALID_REQUEST", 400);
  requireExactKeys(body.value, [], ["reason"]);
  if (action === "post" && body.value["reason"] !== undefined) {
    throw new ApiInputError("INVALID_REQUEST", 400);
  }
  const reason = body.value["reason"] === undefined
    ? undefined
    : requireString(body.value["reason"], 3, 1_000);
  if (action === "reject" && reason === undefined) {
    throw new ApiInputError("INVALID_REQUEST", 400);
  }
  return {
    ...(reason ? { reason } : {}),
    idempotency: readIdempotency(request, body.requestHash)
  };
}

export function parseReportRange(url: URL): ReportRange {
  const from = requireDate(url.searchParams.get("from"));
  const to = requireDate(url.searchParams.get("to"));
  const inclusiveDays =
    (Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`))
      / millisecondsPerDay + 1;
  if (
    from > to
    || inclusiveDays > maximumReportRangeDays
    || url.searchParams.getAll("from").length !== 1
    || url.searchParams.getAll("to").length !== 1
    || [...url.searchParams.keys()].some((key) => !["from", "to"].includes(key))
  ) {
    throw new ApiInputError("INVALID_REPORT_RANGE", 400);
  }
  return { from, to };
}

export function parseGeneralLedgerQuery(url: URL): GeneralLedgerQuery {
  const accountId = requireUuid(url.searchParams.get("accountId"));
  const from = requireDate(url.searchParams.get("from"));
  const to = requireDate(url.searchParams.get("to"));
  const rawLimit = url.searchParams.get("limit") ?? "200";
  const inclusiveDays =
    (Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`))
      / millisecondsPerDay + 1;
  if (
    !/^\d+$/.test(rawLimit)
    || Number(rawLimit) < 1
    || Number(rawLimit) > 500
    || from > to
    || inclusiveDays > maximumReportRangeDays
    || url.searchParams.getAll("accountId").length !== 1
    || url.searchParams.getAll("from").length !== 1
    || url.searchParams.getAll("to").length !== 1
    || url.searchParams.getAll("limit").length > 1
    || [...url.searchParams.keys()].some(
      (key) => !["accountId", "from", "to", "limit"].includes(key)
    )
  ) {
    throw new ApiInputError("INVALID_REPORT_RANGE", 400);
  }
  return { accountId, from, to, limit: Number(rawLimit) };
}
