import { createHash } from "node:crypto";
import { z } from "zod";
import { classifyCustomerIdentifier } from "../../shared/customerRecognition.ts";

// Wathq Commercial Registration, v6.14.0, GET /info/{id}.
// https://wathq.sa/apis/commercial-registration-new-legislation
// No client-provided URL, credentials or identity. Never call this from a page
// load, automatic retry, or local recognition. A lookup can consume paid quota.
const endpoint = "https://api.wathq.sa/commercial-registration/info/";
const maxBytes = 256 * 1024;
const requestSchema = z.object({
  recognitionId: z.string().uuid(),
  requestId: z.string().uuid(),
  unifiedNumber: z.string().min(1).max(32),
  confirmWathqLookup: z.literal(true),
}).strict();
const label = z.string().trim().min(1).max(512).regex(/^[^\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+$/u);
const infoSchema = z.object({
  crNationalNumber: z.string().regex(/^7\d{9}$/),
  name: label,
  status: z.object({ id: z.number().int().positive(), name: label }),
  headquarterCityName: label.nullish(),
  activities: z.array(z.object({ id: z.string().regex(/^\d{1,16}$/), name: label })).max(500).nullish(),
});

type Session = {
  tenantId: string;
  user: { id: number; role: string; status: string; tenantId?: string | null };
};
type Lookup = Readonly<{
  operation: "WATHQ_CR_INFO";
  tenantId: string;
  userId: number;
  recognitionId: string;
  requestId: string;
  identifierHash: string;
}>;

// Supply these dependencies from the authenticated server, never from RPC input.
// Keep local customerRecognition unmodified. 0076 accepts MANUAL summaries only.
export type WathqServerGates = {
  appScope: string | undefined;
  enabled: boolean;
  // Recheck the current membership, settings module, permission and legal admission.
  access: (session: Session) => Promise<{
    tenantId: string; enabledModules: readonly string[]; permissions: readonly string[];
  }>;
  admission: (tenantId: string) => Promise<{ allowed: boolean; status: string }>;
  // Read by tenant_id AND recognition id, returning only these columns from 0076.
  recognition: (tenantId: string, id: string) => Promise<{
    tenant_id: string; id: string; identifier_kind: string; identifier_hash: string;
  } | null>;
  // Atomically claim an unexpired one-use approval for this exact operation,
  // tenant, actor, subject, quota/cost and request ID. A replay must return null.
  // Bind the provider credential to this tenant, never to the platform owner.
  consumeApproval: (lookup: Lookup) => Promise<(Lookup & {
    apiKey: string; expiresAtMs: number; transferApproved: boolean; quotaApproved: boolean;
  }) | null>;
};

type Failure = "DISABLED" | "DENIED" | "INVALID_REQUEST" | "UNIFIED_NUMBER_REQUIRED" |
  "APPROVAL_REQUIRED" | "NOT_FOUND" | "REJECTED" | "AUTH_FAILED" | "QUOTA_EXCEEDED" |
  "UNAVAILABLE" | "INVALID_RESPONSE";
export type WathqVerification =
  | { ok: false; code: Failure }
  | {
    ok: true; source: "WATHQ_CR_INFO"; checkedAt: string;
    registration: Omit<z.output<typeof infoSchema>, "crNationalNumber">;
  };

async function readInfo(response: Response) {
  const mime = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (mime !== "application/json" || !response.body ||
      Number(response.headers.get("content-length")) > maxBytes) {
    await response.body?.cancel();
    return null;
  }
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return null;
      }
      parts.push(value);
    }
    const json: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(parts)));
    const result = infoSchema.safeParse(json);
    return result.success ? result.data : null;
  } finally {
    reader.releaseLock();
  }
}

/** One user-initiated, read-only preview. A returned record is not an approval
 * of the customer, legal admission, an active status, or a saved verification. */
export async function verifyRecognizedRegistration(
  session: Session,
  input: unknown,
  gates: WathqServerGates,
  request: typeof fetch = fetch,
): Promise<WathqVerification> {
  if (gates.appScope !== "business" || gates.enabled !== true) return { ok: false, code: "DISABLED" };
  const { tenantId, user } = session;
  if (user.role !== "admin" || user.status !== "active" || user.tenantId !== tenantId ||
      !Number.isSafeInteger(user.id) || user.id < 1 || !/^[a-z0-9][a-z0-9_-]{2,63}$/i.test(tenantId) ||
      /^(platform|default)$/i.test(tenantId)) return { ok: false, code: "DENIED" };
  const parsed = requestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "INVALID_REQUEST" };
  const { unifiedNumber, recognitionId, requestId } = parsed.data;
  const identifier = classifyCustomerIdentifier(unifiedNumber);
  // Ordinary CR numbers are only supported by this endpoint for struck-off
  // registrations. Never guess a number type, send individual IDs or fall back.
  if (identifier?.kind !== "UNIFIED_REGISTRATION") return { ok: false, code: "UNIFIED_NUMBER_REQUIRED" };
  const identifierHash = createHash("sha256").update(identifier.normalized).digest("hex");
  const lookup: Lookup = Object.freeze({
    operation: "WATHQ_CR_INFO", tenantId, userId: user.id, recognitionId, requestId, identifierHash,
  });
  let apiKey: string;
  try {
    const scope = await gates.access(session);
    if (scope.tenantId !== tenantId || !scope.enabledModules.includes("settings") ||
        !scope.permissions.includes("settings")) return { ok: false, code: "DENIED" };
    const admission = await gates.admission(tenantId);
    if (admission.status !== "APPROVED" || admission.allowed !== true) return { ok: false, code: "DENIED" };
    const row = await gates.recognition(tenantId, recognitionId);
    if (!row || row.tenant_id !== tenantId || row.id !== recognitionId ||
        row.identifier_kind !== identifier.kind || row.identifier_hash !== identifierHash) {
      return { ok: false, code: "DENIED" };
    }
    const grant = await gates.consumeApproval(lookup);
    if (!grant || (Object.keys(lookup) as (keyof Lookup)[]).some(k => lookup[k] !== grant[k]) ||
        grant.quotaApproved !== true || grant.transferApproved !== true ||
        !Number.isSafeInteger(grant.expiresAtMs) || grant.expiresAtMs <= Date.now() ||
        typeof grant.apiKey !== "string" || !/^[\x21-\x7e]{1,1024}$/.test(grant.apiKey)) {
      return { ok: false, code: "APPROVAL_REQUIRED" };
    }
    apiKey = grant.apiKey;
  } catch {
    return { ok: false, code: "DENIED" };
  }
  // Never log provider details. URLs contain the number, and exceptions may echo it.
  try {
    const response = await request(endpoint + identifier.normalized + "?language=ar", {
      method: "GET", headers: { Accept: "application/json", apiKey },
      credentials: "omit", redirect: "error", cache: "no-store", referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(8000),
    });
    if (response.status !== 200 || response.redirected) {
      await response.body?.cancel();
      const code = response.status;
      if (code === 401 || code === 403) return { ok: false, code: "AUTH_FAILED" };
      if (code === 404) return { ok: false, code: "NOT_FOUND" };
      if (code === 429) return { ok: false, code: "QUOTA_EXCEEDED" };
      if (code === 400) return { ok: false, code: "REJECTED" };
      return { ok: false, code: "UNAVAILABLE" };
    }
    const info = await readInfo(response);
    if (!info || info.crNationalNumber !== identifier.normalized) return { ok: false, code: "INVALID_RESPONSE" };
    const { name, status, headquarterCityName, activities } = info;
    return {
      ok: true, source: lookup.operation, checkedAt: new Date().toISOString(),
      registration: { name, status, headquarterCityName, activities },
    };
  } catch (error) {
    return { ok: false, code: error instanceof SyntaxError ? "INVALID_RESPONSE" : "UNAVAILABLE" };
  }
}
