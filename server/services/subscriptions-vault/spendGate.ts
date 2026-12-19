import { createHash } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { SPEND_TOKEN_TTL_SECONDS, type VaultSpendAction } from "../../../shared/subscriptions-vault";
import { findQuote, findSpendByTokenHash, insertQuote, lockSpend, type VaultDb } from "./store";

export class UnauthorizedSpendAttempt extends Error {
  readonly code = "UNAUTHORIZED_SPEND_ATTEMPT" as const;
  readonly reason: string;

  constructor(reason: string) {
    super("UNAUTHORIZED_SPEND_ATTEMPT");
    this.name = "UnauthorizedSpendAttempt";
    this.reason = reason;
  }
}

const ISSUER = "hrb-subscriptions-vault";
const AUDIENCE = "spend-approval";

export function spendSecret(env: NodeJS.ProcessEnv = process.env): Uint8Array {
  const raw = env.HRB_VAULT_SPEND_JWS_SECRET?.trim() ?? "";
  if (raw.length < 32) throw new UnauthorizedSpendAttempt("BLOCKED_MISSING_ENV:HRB_VAULT_SPEND_JWS_SECRET");
  return new TextEncoder().encode(raw);
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function quoteSubscriptionAction(db: VaultDb, input: {
  idempotencyKey: string;
  itemId: string;
  actionType: VaultSpendAction;
  quotedAmountMinor: number;
  maxAllowedMinor: number;
  currency: string;
  approvedBy: string | null;
  now?: Date;
}) {
  if (!/^[A-Za-z0-9:_-]{8,128}$/.test(input.idempotencyKey)) {
    throw new UnauthorizedSpendAttempt("IDEMPOTENCY_KEY_INVALID");
  }
  if (!Number.isInteger(input.maxAllowedMinor) || input.maxAllowedMinor < 0) {
    throw new UnauthorizedSpendAttempt("CEILING_INVALID");
  }
  if (!Number.isInteger(input.quotedAmountMinor) || input.quotedAmountMinor < 0 || input.quotedAmountMinor > input.maxAllowedMinor) {
    throw new UnauthorizedSpendAttempt("QUOTE_ABOVE_CEILING");
  }
  const existing = await findQuote(db, input.idempotencyKey);
  if (existing) return existing;
  const now = input.now ?? new Date();
  return insertQuote(db, {
    ...input,
    expiresAt: new Date(now.getTime() + SPEND_TOKEN_TTL_SECONDS * 1000),
  });
}

export async function signHumanSpendJws(input: {
  idempotencyKey: string;
  itemId: string;
  actionType: VaultSpendAction;
  maxAllowedMinor: number;
  approvedBy: string;
}, env: NodeJS.ProcessEnv = process.env): Promise<string> {
  const secret = spendSecret(env);
  return new SignJWT({
    idempotencyKey: input.idempotencyKey,
    itemId: input.itemId,
    actionType: input.actionType,
    maxAllowedMinor: input.maxAllowedMinor,
    approvedBy: input.approvedBy,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setSubject(input.approvedBy)
    .setJti(crypto.randomUUID())
    .setIssuedAt()
    .setExpirationTime(`${SPEND_TOKEN_TTL_SECONDS}s`)
    .sign(secret);
}

interface SpendClaims {
  idempotencyKey: string;
  itemId: string;
  actionType: VaultSpendAction;
  maxAllowedMinor: number;
  approvedBy: string;
  iat: number;
  exp: number;
}

async function readClaims(token: string, env: NodeJS.ProcessEnv): Promise<SpendClaims> {
  const secret = spendSecret(env);
  const { payload } = await jwtVerify(token, secret, { issuer: ISSUER, audience: AUDIENCE });
  const iat = payload.iat;
  const exp = payload.exp;
  if (!iat || !exp || exp - iat > SPEND_TOKEN_TTL_SECONDS || exp <= iat) {
    throw new UnauthorizedSpendAttempt("JWS_TTL");
  }
  const action = payload.actionType;
  if (action !== "renew" && action !== "subscribe" && action !== "topup" && action !== "upgrade") {
    throw new UnauthorizedSpendAttempt("JWS_ACTION");
  }
  if (typeof payload.idempotencyKey !== "string" || typeof payload.itemId !== "string") {
    throw new UnauthorizedSpendAttempt("JWS_CLAIMS");
  }
  if (typeof payload.maxAllowedMinor !== "number" || typeof payload.approvedBy !== "string") {
    throw new UnauthorizedSpendAttempt("JWS_CLAIMS");
  }
  return {
    idempotencyKey: payload.idempotencyKey,
    itemId: payload.itemId,
    actionType: action,
    maxAllowedMinor: payload.maxAllowedMinor,
    approvedBy: payload.approvedBy,
    iat,
    exp,
  };
}

function quoteExpiryMs(value: Date | string): number {
  const parsed = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return parsed;
}

async function rejectAndLock(db: VaultDb, quoteId: string, token: string | null, reason: string, approvedBy: string | null): Promise<never> {
  const won = await lockSpend(db, quoteId, {
    status: "BLOCKED",
    jwsTokenHash: token ? hashToken(token) : null,
    approvedBy,
    executionReceiptJson: {
      outcome: "REJECTED",
      code: "UNAUTHORIZED_SPEND_ATTEMPT",
      reason,
      externalCharge: "NOT_PERFORMED",
      lockedAt: new Date().toISOString(),
    },
  });
  throw new UnauthorizedSpendAttempt(won ? reason : "QUOTE_NOT_OPEN");
}

/**
 * Records an approved action only when a QUOTED row, a single-use 5-minute
 * human JWS, and an amount inside the ceiling all match. The token is locked
 * on both accept and reject. No payment connector is called.
 */
export async function executeSubscriptionAction(db: VaultDb, input: {
  token: string | null | undefined;
  idempotencyKey: string;
  amountMinor: number;
}, env: NodeJS.ProcessEnv = process.env) {
  const token = input.token?.trim() ?? "";
  const quote = await findQuote(db, input.idempotencyKey);
  if (!token) {
    if (quote && quote.status === "QUOTED") await rejectAndLock(db, quote.id, null, "MISSING_JWS", quote.approvedBy);
    throw new UnauthorizedSpendAttempt("MISSING_JWS");
  }

  const tokenHash = hashToken(token);
  const reused = await findSpendByTokenHash(db, tokenHash);
  if (reused) {
    throw new UnauthorizedSpendAttempt("TOKEN_REUSED");
  }

  let claims: SpendClaims;
  try {
    claims = await readClaims(token, env);
  } catch (error) {
    if (quote && quote.status === "QUOTED") await rejectAndLock(db, quote.id, token, error instanceof UnauthorizedSpendAttempt ? error.reason : "JWS_INVALID", null);
    if (error instanceof UnauthorizedSpendAttempt) throw error;
    throw new UnauthorizedSpendAttempt("JWS_INVALID");
  }

  if (!quote || quote.status !== "QUOTED") {
    throw new UnauthorizedSpendAttempt("QUOTE_NOT_OPEN");
  }
  if (claims.idempotencyKey !== input.idempotencyKey || claims.idempotencyKey !== quote.idempotencyKey) {
    await rejectAndLock(db, quote.id, token, "IDEMPOTENCY_MISMATCH", claims.approvedBy);
  }
  if (claims.itemId !== quote.itemId || claims.actionType !== quote.actionType) {
    await rejectAndLock(db, quote.id, token, "QUOTE_MISMATCH", claims.approvedBy);
  }
  if (claims.maxAllowedMinor !== quote.maxAllowedMinor) {
    await rejectAndLock(db, quote.id, token, "CEILING_MISMATCH", claims.approvedBy);
  }
  if (!Number.isInteger(input.amountMinor) || input.amountMinor < 0 || input.amountMinor > quote.maxAllowedMinor) {
    await rejectAndLock(db, quote.id, token, "AMOUNT_OVER_CEILING", claims.approvedBy);
  }
  if (quoteExpiryMs(quote.expiresAt) <= Date.now()) {
    await rejectAndLock(db, quote.id, token, "QUOTE_EXPIRED", claims.approvedBy);
  }

  const won = await lockSpend(db, quote.id, {
    status: "EXECUTED",
    jwsTokenHash: tokenHash,
    approvedBy: claims.approvedBy,
    executionReceiptJson: {
      outcome: "RECORDED",
      code: "EXECUTED",
      amountMinor: input.amountMinor,
      maxAllowedMinor: quote.maxAllowedMinor,
      externalCharge: "NOT_PERFORMED",
      reason: "connectors_are_read_only",
      lockedAt: new Date().toISOString(),
    },
  });
  if (!won) throw new UnauthorizedSpendAttempt("QUOTE_NOT_OPEN");
  const locked = await findQuote(db, quote.idempotencyKey);
  if (!locked) throw new UnauthorizedSpendAttempt("RECEIPT_MISSING");
  return locked;
}
