import { createPublicKey, verify, type KeyObject } from "node:crypto";
import { readFileSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import type { RuntimeConfig } from "@hrb/runtime";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface FinancialIdentity {
  readonly tenantId: string;
  readonly legalEntityId: string;
  readonly branchScope: "all" | "branch";
  readonly branchId?: string;
  readonly actorId: string;
  readonly sessionId: string;
  readonly tokenId: string;
}

export interface FinancialAuthenticator {
  readonly configured: boolean;
  authenticate(request: IncomingMessage): Promise<FinancialIdentity>;
}

export class AuthenticationError extends Error {
  constructor(
    readonly code: "AUTH_NOT_CONFIGURED" | "AUTHENTICATION_REQUIRED" | "INVALID_ACCESS_TOKEN",
    readonly statusCode: 401 | 503
  ) {
    super(code);
    this.name = "AuthenticationError";
  }
}

interface AccessClaims {
  readonly iss: string;
  readonly aud: string;
  readonly sub: string;
  readonly jti: string;
  readonly tenant_id: string;
  readonly legal_entity_id: string;
  readonly branch_scope: "all" | "branch";
  readonly branch_id?: string;
  readonly session_id: string;
  readonly iat: number;
  readonly exp: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function decodeJsonSegment(segment: string): unknown {
  if (segment.length === 0 || segment.length > 12_000) {
    throw new AuthenticationError("INVALID_ACCESS_TOKEN", 401);
  }
  try {
    return JSON.parse(Buffer.from(segment, "base64url").toString("utf8")) as unknown;
  } catch {
    throw new AuthenticationError("INVALID_ACCESS_TOKEN", 401);
  }
}

function requireUuid(value: unknown): string {
  if (typeof value !== "string" || !uuidPattern.test(value)) {
    throw new AuthenticationError("INVALID_ACCESS_TOKEN", 401);
  }
  return value.toLowerCase();
}

function requireString(value: unknown, maximumLength = 256): string {
  if (
    typeof value !== "string"
    || value.length === 0
    || value.length > maximumLength
  ) {
    throw new AuthenticationError("INVALID_ACCESS_TOKEN", 401);
  }
  return value;
}

function parseClaims(
  value: unknown,
  config: RuntimeConfig,
  nowSeconds: number
): AccessClaims {
  if (!isRecord(value)) {
    throw new AuthenticationError("INVALID_ACCESS_TOKEN", 401);
  }
  const branchScope = value["branch_scope"];
  if (branchScope !== "all" && branchScope !== "branch") {
    throw new AuthenticationError("INVALID_ACCESS_TOKEN", 401);
  }
  const branchId = value["branch_id"];
  if (
    (branchScope === "branch" && (typeof branchId !== "string" || !uuidPattern.test(branchId)))
    || (branchScope === "all" && branchId !== undefined)
  ) {
    throw new AuthenticationError("INVALID_ACCESS_TOKEN", 401);
  }
  const issuedAt = value["iat"];
  const expiresAt = value["exp"];
  if (!Number.isInteger(issuedAt) || !Number.isInteger(expiresAt)) {
    throw new AuthenticationError("INVALID_ACCESS_TOKEN", 401);
  }
  const iat = issuedAt as number;
  const exp = expiresAt as number;
  const skew = config.financialAuthClockSkewSeconds;
  if (
    iat > nowSeconds + skew
    || exp <= nowSeconds - skew
    || exp <= iat
    || exp - iat > config.financialAuthMaxTokenTtlSeconds
  ) {
    throw new AuthenticationError("INVALID_ACCESS_TOKEN", 401);
  }
  const issuer = requireString(value["iss"], 128);
  const audience = requireString(value["aud"], 128);
  if (
    issuer !== config.financialAuthIssuer
    || audience !== config.financialAuthAudience
  ) {
    throw new AuthenticationError("INVALID_ACCESS_TOKEN", 401);
  }
  return {
    iss: issuer,
    aud: audience,
    sub: requireUuid(value["sub"]),
    jti: requireUuid(value["jti"]),
    tenant_id: requireUuid(value["tenant_id"]),
    legal_entity_id: requireUuid(value["legal_entity_id"]),
    branch_scope: branchScope,
    ...(typeof branchId === "string" ? { branch_id: branchId.toLowerCase() } : {}),
    session_id: requireUuid(value["session_id"]),
    iat,
    exp
  };
}

function verifyToken(
  compactAccessCredential: string,
  publicKey: KeyObject,
  config: RuntimeConfig,
  nowSeconds: number
): FinancialIdentity {
  if (compactAccessCredential.length > 16_384) {
    throw new AuthenticationError("INVALID_ACCESS_TOKEN", 401);
  }
  const segments = compactAccessCredential.split(".");
  if (segments.length !== 3) {
    throw new AuthenticationError("INVALID_ACCESS_TOKEN", 401);
  }
  const [headerSegment, payloadSegment, signatureSegment] = segments;
  if (
    headerSegment === undefined
    || payloadSegment === undefined
    || signatureSegment === undefined
  ) {
    throw new AuthenticationError("INVALID_ACCESS_TOKEN", 401);
  }
  const header = decodeJsonSegment(headerSegment);
  if (
    !isRecord(header)
    || header["alg"] !== "EdDSA"
    || header["typ"] !== "JWT"
  ) {
    throw new AuthenticationError("INVALID_ACCESS_TOKEN", 401);
  }
  let signature: Buffer;
  try {
    signature = Buffer.from(signatureSegment, "base64url");
  } catch {
    throw new AuthenticationError("INVALID_ACCESS_TOKEN", 401);
  }
  const signed = Buffer.from(`${headerSegment}.${payloadSegment}`, "ascii");
  if (!verify(null, signed, publicKey, signature)) {
    throw new AuthenticationError("INVALID_ACCESS_TOKEN", 401);
  }
  const claims = parseClaims(decodeJsonSegment(payloadSegment), config, nowSeconds);
  return {
    tenantId: claims.tenant_id,
    legalEntityId: claims.legal_entity_id,
    branchScope: claims.branch_scope,
    ...(claims.branch_id ? { branchId: claims.branch_id } : {}),
    actorId: claims.sub,
    sessionId: claims.session_id,
    tokenId: claims.jti
  };
}

export function createFinancialAuthenticator(
  config: RuntimeConfig,
  options: { readonly now?: () => number } = {}
): FinancialAuthenticator {
  if (config.financialAuthPublicKeyFile === undefined) {
    return {
      configured: false,
      async authenticate() {
        throw new AuthenticationError("AUTH_NOT_CONFIGURED", 503);
      }
    };
  }
  let publicKey: KeyObject;
  try {
    publicKey = createPublicKey(
      readFileSync(config.financialAuthPublicKeyFile, "utf8")
    );
    if (publicKey.asymmetricKeyType !== "ed25519") {
      throw new Error("wrong key type");
    }
  } catch {
    return {
      configured: false,
      async authenticate() {
        throw new AuthenticationError("AUTH_NOT_CONFIGURED", 503);
      }
    };
  }
  const now = options.now ?? (() => Date.now());
  return {
    configured: true,
    async authenticate(request) {
      const authorization = request.headers.authorization;
      if (
        authorization === undefined
        || Array.isArray(authorization)
        || !authorization.startsWith("Bearer ")
      ) {
        throw new AuthenticationError("AUTHENTICATION_REQUIRED", 401);
      }
      return verifyToken(
        authorization.slice("Bearer ".length),
        publicKey,
        config,
        Math.floor(now() / 1_000)
      );
    }
  };
}
