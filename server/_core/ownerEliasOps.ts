import { createPrivateKey, randomBytes, sign } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { isActivePlatformObserverOwner } from "../auth/platformOwner";

// Separate from the free-text execution bridge. No chat text, uploads, provider
// names, customer identifiers or browser-controlled URLs reach this webhook.
export const eliasOpsInput = z.object({
  action: z.enum(["check", "maintenance", "connections"]),
  confirmed: z.literal(true),
}).strict();

type Action = z.infer<typeof eliasOpsInput>["action"];
const jobId = z.string().regex(/^[1-9][0-9]{0,19}$/);
const envelope = z.object({
  bridge: z.literal("HRB_OWNER_OPS_V1"),
  nonce: z.string().regex(/^[a-f0-9]{32}$/),
  jobId,
  release: z.enum(["VERIFIED_LIVE", "DIFFERENT", "UNVERIFIED", "HEALTH_UNVERIFIED"]),
  guestDenied: z.boolean(),
  loginPage: z.boolean(),
  ownerPage: z.boolean(),
  officeSha: z.string().regex(/^[a-f0-9]{40}$/).nullable(),
});
const configured = z.boolean().nullable();
const connectionReport = z.object({
  google: configured, microsoft: configured, email: configured, phone: configured,
  probe: jobId, service: z.boolean(), update: z.boolean(), buildList: z.boolean(),
  previous: jobId.nullable(),
  github: z.enum(["PUSH_VISIBLE", "READ_VISIBLE", "UNKNOWN"]).optional(),
}).strict().refine(info => !info.update || info.service);
const receipt = z.discriminatedUnion("action", [
  envelope.extend({
    action: z.literal("connections"),
    ticket: z.null(),
    maintenanceId: z.null(),
    maintenanceState: z.null(),
    connections: connectionReport,
  }).strict(),
  envelope.extend({
    action: z.literal("check"),
    ticket: z.null(),
    maintenanceId: z.null(),
    maintenanceState: z.null(),
  }).strict(),
  envelope.extend({
    action: z.literal("maintenance"),
    ticket: z.number().int().positive(),
    maintenanceId: jobId,
    maintenanceState: z.enum(["CHECKED", "PARTIAL"]),
  }).strict(),
]);

function configuration() {
  const url = process.env.HRB_OWNER_ELIAS_OPS_URL;
  const material = process.env.HRB_OWNER_CHAT_SIGNING_KEY?.trim();
  if (
    process.env.HRB_OWNER_ELIAS_OPS_ENABLED !== "true" ||
    !url || !material ||
    !/^https:\/\/hrb-smart-business-house\.app\.n8n\.cloud\/webhook\/madar-owner-ops-v1-[a-f0-9]{32}$/.test(url)
  ) return null;
  try {
    const bytes = Buffer.from(material, "base64");
    if (bytes.toString("base64") !== material) return null;
    const key = createPrivateKey({ key: bytes, type: "pkcs8", format: "der" });
    return key.asymmetricKeyType === "ed25519" ? { url, key } : null;
  } catch {
    return null;
  }
}

export function eliasOpsConfigured() {
  return Boolean(configuration());
}

export function requireEliasOwner(
  user: Parameters<typeof isActivePlatformObserverOwner>[0],
  headers: { origin?: string; "content-type"?: string; authorization?: string }
) {
  if (!isActivePlatformObserverOwner(user) ||
      headers.origin !== "https://hrb.it.com" || headers.authorization ||
      !/^application\/json(?:\s*;|$)/i.test(headers["content-type"] ?? "")) {
    throw new TRPCError({ code: "FORBIDDEN", message: "هذا الإجراء مخصص لجلسة مالك مَدار النشطة." });
  }
}

// Enforce the byte limit even on chunked responses. Never persist raw provider
// output or include it in client errors, even for the older execution channel.
export async function readExecutionReceipt(response: Response, limit = 4096): Promise<unknown> {
  if (response.status !== 200 || !response.body ||
      !/^application\/json(?:\s*;|$)/i.test(response.headers.get("content-type") ?? "") ||
      Number(response.headers.get("content-length")) > limit) {
    await response.body?.cancel();
    return null;
  }
  const reader = response.body.getReader();
  const chunks: Buffer[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(Buffer.from(value));
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return null;
  }
}

// Concurrent repeated taps must not issue a second write on the same instance.
// The workflow is responsible for idempotent maintenance upserts across replicas.
const running = new Set<Action>();
export async function runEliasOps(action: Action) {
  const config = configuration();
  if (!config) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "قناة فحص إلياس غير مهيأة." });
  }
  if (running.has(action)) {
    throw new TRPCError({ code: "CONFLICT", message: "هذه العملية قيد التنفيذ بالفعل." });
  }
  running.add(action);
  try {
    const nonce = randomBytes(16).toString("hex");
    const signed = JSON.stringify({
      purpose: action === "connections" ? "hrb.it.com/owner/ops/2" : "hrb.it.com/owner/ops/1",
      at: Date.now(),
      nonce,
      action,
    });
    const response = await fetch(config.url, {
      method: "POST",
      redirect: "error",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        signed,
        signature: sign(null, Buffer.from(signed), config.key).toString("base64url"),
      }),
      signal: AbortSignal.timeout(45_000),
    });
    const data = receipt.parse(await readExecutionReceipt(response));
    if (data.nonce !== nonce || data.action !== action) throw new Error("Receipt mismatch");
    const { nonce: _nonce, ...evidence } = data;
    return evidence;
  } catch {
    throw new TRPCError({
      code: "BAD_GATEWAY",
      message: "لم يتأكد إيصال إلياس. تحقّق من سجل التشغيل قبل تكرار الطلب.",
    });
  } finally {
    running.delete(action);
  }
}
