import { createHash, randomBytes } from "node:crypto";

export const ACTION_PURPOSES = [
  "LOGIN_HANDOFF",
  "DEVICE_PAIR",
  "INVITE",
  "TASK",
  "COUPON",
  "REFERRAL",
  "LOYALTY_REWARD",
  "DOCUMENT",
  "RECEIPT",
  "CHECKIN",
  "GENERIC_ACTION",
] as const;

export type ActionPurpose = (typeof ACTION_PURPOSES)[number];

export const AUTOMATION_EVENTS = [
  "LOW_STOCK",
  "DOCUMENT_EXPIRING",
  "INVOICE_MISMATCH",
  "CUSTOMER_ONBOARDING",
  "SLA_BREACH",
  "QR_SCANNED",
] as const;

export type AutomationEvent = (typeof AUTOMATION_EVENTS)[number];
export type TaskPriority = "LOW" | "NORMAL" | "HIGH" | "CRITICAL";

const CANONICAL_ORIGIN = "https://hrb.it.com";
const HUMAN_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const MAX_MULTI_USE = 1_000_000;

const TTL_CAP_SECONDS: Record<ActionPurpose, number> = {
  LOGIN_HANDOFF: 10 * 60,
  DEVICE_PAIR: 10 * 60,
  INVITE: 7 * 24 * 60 * 60,
  TASK: 7 * 24 * 60 * 60,
  COUPON: 365 * 24 * 60 * 60,
  REFERRAL: 365 * 24 * 60 * 60,
  LOYALTY_REWARD: 365 * 24 * 60 * 60,
  DOCUMENT: 24 * 60 * 60,
  RECEIPT: 30 * 24 * 60 * 60,
  CHECKIN: 24 * 60 * 60,
  GENERIC_ACTION: 7 * 24 * 60 * 60,
};

const SINGLE_USE_PURPOSES = new Set<ActionPurpose>([
  "LOGIN_HANDOFF",
  "DEVICE_PAIR",
  "INVITE",
  "TASK",
  "DOCUMENT",
  "RECEIPT",
  "CHECKIN",
]);

export type OpaqueActionRecord = {
  tenantId: string;
  purpose: ActionPurpose;
  target: string;
  tokenHash: string;
  codeHash: string;
  createdAt: string;
  expiresAt: string;
  maxUses: number;
  usageCount: number;
  revokedAt: string | null;
};

export type IssuedOpaqueAction = {
  token: string;
  code: string;
  href: string;
  qrPayload: string;
  record: OpaqueActionRecord;
};

export type IssueOpaqueActionInput = {
  tenantId: string;
  purpose: ActionPurpose;
  target: string;
  ttlSeconds: number;
  maxUses?: number;
  now?: Date;
};

export type ConsumabilityResult =
  | { allowed: true }
  | { allowed: false; reason: "REVOKED" | "EXPIRED" | "USE_LIMIT_REACHED" };

export type TaskBlueprint = {
  tenantId: string;
  event: AutomationEvent;
  entityRef: string;
  dedupeKey: string;
  title: string;
  priority: TaskPriority;
  dueAt: string;
  actionTarget: string;
};

export type VipTier = "STANDARD" | "SILVER" | "GOLD" | "VIP";

function assertNonEmptyOpaqueId(value: string, field: string): string {
  const normalized = value.trim();
  if (!normalized || normalized.length > 128 || /[\u0000-\u001f\u007f]/.test(normalized)) {
    throw new Error(`${field.toUpperCase()}_INVALID`);
  }
  return normalized;
}

export function hashActionSecret(value: string): string {
  if (!value) throw new Error("ACTION_SECRET_REQUIRED");
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function normalizeActionTarget(target: string): string {
  const raw = target.trim();
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\") || /[\u0000-\u001f\u007f]/.test(raw)) {
    throw new Error("ACTION_TARGET_MUST_BE_INTERNAL");
  }
  const parsed = new URL(raw, CANONICAL_ORIGIN);
  if (parsed.origin !== CANONICAL_ORIGIN) throw new Error("ACTION_TARGET_MUST_BE_INTERNAL");
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}

function randomHumanCode(length = 10): string {
  if (!Number.isInteger(length) || length < 6 || length > 32) throw new Error("CODE_LENGTH_INVALID");
  const ceiling = Math.floor(256 / HUMAN_CODE_ALPHABET.length) * HUMAN_CODE_ALPHABET.length;
  let value = "";
  while (value.length < length) {
    for (const byte of randomBytes(length * 2)) {
      if (byte >= ceiling) continue;
      value += HUMAN_CODE_ALPHABET[byte % HUMAN_CODE_ALPHABET.length];
      if (value.length === length) break;
    }
  }
  return value;
}

export function issueOpaqueAction(input: IssueOpaqueActionInput): IssuedOpaqueAction {
  const tenantId = assertNonEmptyOpaqueId(input.tenantId, "tenant_id");
  const target = normalizeActionTarget(input.target);
  if (!ACTION_PURPOSES.includes(input.purpose)) throw new Error("ACTION_PURPOSE_INVALID");
  if (!Number.isInteger(input.ttlSeconds) || input.ttlSeconds < 30 || input.ttlSeconds > TTL_CAP_SECONDS[input.purpose]) {
    throw new Error("ACTION_TTL_INVALID");
  }

  const requestedMaxUses = input.maxUses ?? 1;
  if (!Number.isInteger(requestedMaxUses) || requestedMaxUses < 1 || requestedMaxUses > MAX_MULTI_USE) {
    throw new Error("ACTION_MAX_USES_INVALID");
  }
  if (SINGLE_USE_PURPOSES.has(input.purpose) && requestedMaxUses !== 1) {
    throw new Error("ACTION_PURPOSE_REQUIRES_SINGLE_USE");
  }

  const now = input.now ?? new Date();
  if (Number.isNaN(now.getTime())) throw new Error("ACTION_TIME_INVALID");

  // Only the random opaque token is public. Tenant, purpose and destination are
  // persisted server-side and therefore never leak through a QR code or link.
  const token = `act_${randomBytes(32).toString("base64url")}`;
  const code = randomHumanCode();
  const href = `${CANONICAL_ORIGIN}/a/${encodeURIComponent(token)}`;
  const createdAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + input.ttlSeconds * 1000).toISOString();

  return {
    token,
    code,
    href,
    qrPayload: href,
    record: {
      tenantId,
      purpose: input.purpose,
      target,
      tokenHash: hashActionSecret(token),
      codeHash: hashActionSecret(code),
      createdAt,
      expiresAt,
      maxUses: requestedMaxUses,
      usageCount: 0,
      revokedAt: null,
    },
  };
}

export function checkActionConsumability(record: OpaqueActionRecord, now = new Date()): ConsumabilityResult {
  if (record.revokedAt) return { allowed: false, reason: "REVOKED" };
  if (record.usageCount >= record.maxUses) return { allowed: false, reason: "USE_LIMIT_REACHED" };
  if (new Date(record.expiresAt).getTime() <= now.getTime()) return { allowed: false, reason: "EXPIRED" };
  return { allowed: true };
}

const TASK_RECIPES: Record<AutomationEvent, { title: string; priority: TaskPriority; dueMinutes: number; route: string }> = {
  LOW_STOCK: { title: "مراجعة وإعادة طلب المخزون المنخفض", priority: "HIGH", dueMinutes: 60, route: "/retail/operations" },
  DOCUMENT_EXPIRING: { title: "تجديد مستند قبل انتهاء الصلاحية", priority: "HIGH", dueMinutes: 24 * 60, route: "/documents" },
  INVOICE_MISMATCH: { title: "مراجعة عدم تطابق الفاتورة", priority: "CRITICAL", dueMinutes: 30, route: "/sectors/audit-readiness" },
  CUSTOMER_ONBOARDING: { title: "إكمال تهيئة العميل", priority: "NORMAL", dueMinutes: 24 * 60, route: "/workspace" },
  SLA_BREACH: { title: "معالجة تجاوز مهلة الخدمة", priority: "CRITICAL", dueMinutes: 15, route: "/tasks" },
  QR_SCANNED: { title: "تنفيذ الإجراء المرتبط بالرمز", priority: "NORMAL", dueMinutes: 30, route: "/tasks" },
};

export function compileTaskBlueprint(input: {
  tenantId: string;
  event: AutomationEvent;
  entityRef: string;
  now?: Date;
}): TaskBlueprint {
  const tenantId = assertNonEmptyOpaqueId(input.tenantId, "tenant_id");
  const entityRef = assertNonEmptyOpaqueId(input.entityRef, "entity_ref");
  const recipe = TASK_RECIPES[input.event];
  if (!recipe) throw new Error("AUTOMATION_EVENT_UNSUPPORTED");
  const now = input.now ?? new Date();
  const dueAt = new Date(now.getTime() + recipe.dueMinutes * 60_000).toISOString();
  const dedupeKey = createHash("sha256")
    .update(`${tenantId}|${input.event}|${entityRef}`, "utf8")
    .digest("hex");
  return {
    tenantId,
    event: input.event,
    entityRef,
    dedupeKey,
    title: recipe.title,
    priority: recipe.priority,
    dueAt,
    actionTarget: recipe.route,
  };
}

export function calculateEarnedPoints(input: {
  eligibleAmountMinor: number;
  minorUnitsPerPoint: number;
  multiplierBps?: number;
  maxPoints?: number;
}): number {
  const { eligibleAmountMinor, minorUnitsPerPoint } = input;
  const multiplierBps = input.multiplierBps ?? 10_000;
  if (!Number.isSafeInteger(eligibleAmountMinor) || eligibleAmountMinor < 0) throw new Error("LOYALTY_AMOUNT_INVALID");
  if (!Number.isSafeInteger(minorUnitsPerPoint) || minorUnitsPerPoint <= 0) throw new Error("LOYALTY_RATE_INVALID");
  if (!Number.isSafeInteger(multiplierBps) || multiplierBps < 0 || multiplierBps > 100_000) throw new Error("LOYALTY_MULTIPLIER_INVALID");
  const base = Math.floor(eligibleAmountMinor / minorUnitsPerPoint);
  const points = Math.floor((base * multiplierBps) / 10_000);
  if (input.maxPoints === undefined) return points;
  if (!Number.isSafeInteger(input.maxPoints) || input.maxPoints < 0) throw new Error("LOYALTY_CAP_INVALID");
  return Math.min(points, input.maxPoints);
}

export function resolveVipTier(lifetimePoints: number): VipTier {
  if (!Number.isSafeInteger(lifetimePoints) || lifetimePoints < 0) throw new Error("LOYALTY_POINTS_INVALID");
  if (lifetimePoints >= 15_000) return "VIP";
  if (lifetimePoints >= 5_000) return "GOLD";
  if (lifetimePoints >= 1_000) return "SILVER";
  return "STANDARD";
}
