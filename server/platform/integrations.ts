import {
  createHash,
  randomBytes,
  timingSafeEqual,
  createHmac,
} from "node:crypto";
import { Actor, authorize, PlatformError } from "./governance";

export type IntegrationStatus =
  | "NOT_CONFIGURED"
  | "CONFIGURED"
  | "TESTING"
  | "ACTIVE"
  | "DEGRADED"
  | "SUSPENDED"
  | "ERROR";
export interface CredentialVault {
  resolve(reference: string): Promise<string>;
}
export const ADAPTERS = [
  "GitHub",
  "OpenAI",
  "Anthropic",
  "DeepSeek",
  "n8n",
  "Maps",
  "SMS",
  "email",
  "S3",
  "ZATCA",
  "Salla",
  "Zid",
  "payment",
  "shipping",
  "insurance",
  "GPS",
] as const;

export class ApiKeyService {
  private records = new Map<
    string,
    {
      tenantId: string;
      hash: string;
      scopes: string[];
      revealed: boolean;
      revoked: boolean;
    }
  >();
  create(actor: Actor, scopes: string[]) {
    authorize(actor, actor.tenantId, "integrations.keys.manage");
    const id = crypto.randomUUID(),
      secret = randomBytes(32).toString("base64url");
    this.records.set(id, {
      tenantId: actor.tenantId,
      hash: createHash("sha256").update(secret).digest("hex"),
      scopes,
      revealed: false,
      revoked: false,
    });
    return { id, key: `${id}.${secret}` }; // returned once; never persisted in plaintext
  }
  reveal(id: string) {
    const record = this.records.get(id);
    if (!record || record.revealed)
      throw new PlatformError("KEY_NOT_REVEALABLE");
    record.revealed = true;
    return { id, revealed: true }; // plaintext exists only in create response
  }
  verify(key: string, tenantId: string) {
    const [id, secret] = key.split(".");
    const record = this.records.get(id);
    if (!record || record.tenantId !== tenantId || record.revoked || !secret)
      return false;
    const actual = Buffer.from(
      createHash("sha256").update(secret).digest("hex")
    );
    return timingSafeEqual(actual, Buffer.from(record.hash));
  }
  revoke(actor: Actor, id: string) {
    const r = this.records.get(id);
    if (!r) throw new PlatformError("KEY_NOT_FOUND");
    authorize(actor, r.tenantId, "integrations.keys.manage");
    r.revoked = true;
  }
}

export class ReplayGuard {
  private seen = new Set<string>();
  verify(raw: string, signature: string, secret: string, deliveryId: string) {
    if (this.seen.has(deliveryId)) throw new PlatformError("WEBHOOK_REPLAY");
    const expected = createHmac("sha256", secret).update(raw).digest("hex");
    const a = Buffer.from(signature),
      b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b))
      throw new PlatformError("INVALID_WEBHOOK_SIGNATURE");
    this.seen.add(deliveryId);
  }
}

export function authorizeAiAction(
  actor: Actor,
  action: string,
  approved: boolean
) {
  authorize(actor, actor.tenantId, "ai.use");
  if (
    ["POST_LEDGER", "DELETE_DATA", "EXTERNAL_SEND", "EXECUTE_SHELL"].includes(
      action
    )
  )
    throw new PlatformError("AI_ACTION_PROHIBITED");
  if (!approved) throw new PlatformError("HUMAN_APPROVAL_REQUIRED");
}
