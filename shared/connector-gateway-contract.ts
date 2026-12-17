export const CONNECTOR_GATEWAY_CONTRACT_VERSION = "hrb.connector-gateway.v1" as const;

export const CONNECTOR_DOMAINS = ["SPACE", "FLEET", "EXPERT", "SERVICE"] as const;
export const CONNECTOR_PROTOCOLS = ["HTTPS_API", "SIGNED_WEBHOOK", "SIGNED_EXPORT"] as const;
export const DEFERRED_CONNECTOR_IDS = ["google_maps"] as const;

export type ConnectorDomain = (typeof CONNECTOR_DOMAINS)[number];
export type ConnectorProtocol = (typeof CONNECTOR_PROTOCOLS)[number];
export type GatewayBlocker =
  | "CONTRACT_VERSION_UNSUPPORTED"
  | "PROVIDER_IDENTIFIER_INVALID"
  | "PROVIDER_DOMAIN_UNSUPPORTED"
  | "PROVIDER_PROTOCOL_UNSUPPORTED"
  | "PROVIDER_DEFERRED"
  | "OFFICIAL_PROTOCOL_REQUIRED"
  | "TENANT_BINDING_INVALID"
  | "TENANT_IDENTIFIER_FORBIDDEN"
  | "CONNECTOR_IDENTIFIER_INVALID"
  | "INLINE_SECRET_FORBIDDEN"
  | "ENDPOINT_NOT_PUBLIC_HTTPS"
  | "ENDPOINT_QUERY_FRAGMENT_FORBIDDEN"
  | "DNS_RECHECK_REQUIRED"
  | "SCOPE_WILDCARD_FORBIDDEN"
  | "SCOPE_NOT_APPROVED"
  | "WRITE_APPROVAL_REQUIRED"
  | "SIGNATURE_REQUIRED"
  | "SIGNATURE_ALGORITHM_UNSUPPORTED"
  | "SECRET_REFERENCE_REQUIRED"
  | "SECRET_REFERENCE_SCOPE_INVALID"
  | "TIMEOUT_OUT_OF_RANGE"
  | "RETRY_POLICY_INVALID"
  | "RETRY_AFTER_REQUIRED"
  | "RATE_LIMIT_INVALID"
  | "OAUTH_REFRESH_POLICY_REQUIRED"
  | "TOKEN_REFRESH_REQUIRED"
  | "CONNECTION_TEST_RECEIPT_REQUIRED"
  | "CONNECTION_TEST_STALE"
  | "LIVE_ADMISSION_RECEIPT_REQUIRED";

export interface ConnectorGatewayManifest {
  contractVersion: typeof CONNECTOR_GATEWAY_CONTRACT_VERSION;
  connectorId: string;
  providerId: string;
  domain: ConnectorDomain;
  protocol: ConnectorProtocol;
  officialProtocol: boolean;
  tenantBinding: "SERVER_CONTEXT_ONLY";
  endpoint: {
    baseUrl: string;
    dnsPolicy: "RESOLVE_AND_REJECT_PRIVATE_AT_CONNECT_TIME";
  };
  permissions: {
    requestedScopes: readonly string[];
    approvedScopes: readonly string[];
    writeMode: "READ_ONLY" | "EXPLICIT_WRITE";
    writeApprovalRef: string | null;
  };
  security: {
    credentialType: "OAUTH2" | "API_KEY" | "MTLS" | "NONE";
    credentialRef: string | null;
    signature: {
      required: boolean;
      algorithm: "HMAC_SHA256" | "ED25519" | "NONE";
      keyRef: string | null;
    };
    accessTokenExpiresAt: string | null;
    refreshBeforeSeconds: number | null;
  };
  resilience: {
    timeoutMs: number;
    maxAttempts: number;
    respectRetryAfter: boolean;
    rateLimit: {
      requests: number;
      windowSeconds: number;
      maxConcurrency: number;
    };
  };
  connectionTest: {
    status: "PASS" | "FAIL" | "NOT_RUN";
    receiptId: string | null;
    testedAt: string | null;
  };
  admission: {
    mode: "SYNTHETIC_ONLY" | "LIVE_VERIFIED";
    verificationReceiptId: string | null;
  };
}

export interface ConnectorGatewayEvaluation {
  state: "READY_SYNTHETIC" | "READY_LIVE" | "BLOCKED" | "DEFERRED";
  ready: boolean;
  blockers: readonly GatewayBlocker[];
}

const SECRET_REFERENCE_PREFIX = "secret://connector/";
const CONNECTOR_ID_RE = /^(?:x|[a-z0-9][a-z0-9._-]{0,62}[a-z0-9])$/;
const PROVIDER_ID_RE = /^(?:x|[a-z0-9][a-z0-9._-]{0,62}[a-z0-9])$/;
const SECRET_REFERENCE_SEGMENT_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const MAX_CONNECTION_TEST_AGE_MS = 24 * 60 * 60 * 1000;
const ALLOWED_SIGNATURE_ALGORITHMS = new Set(["HMAC_SHA256", "ED25519"]);

function hasForbiddenKey(value: unknown, forbidden: ReadonlySet<string>): boolean {
  if (!value || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some(item => hasForbiddenKey(item, forbidden));
  return Object.entries(value as Record<string, unknown>).some(
    ([key, item]) => forbidden.has(key.toLowerCase()) || hasForbiddenKey(item, forbidden),
  );
}

function ipv4Octets(host: string): readonly number[] | null {
  const parts = host.split(".");
  if (parts.length !== 4 || parts.some(part => !/^\d{1,3}$/.test(part))) return null;
  const octets = parts.map(Number);
  return octets.every(octet => octet >= 0 && octet <= 255) ? octets : null;
}

function mappedIpv4Host(host: string): string | null {
  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(host);
  if (!mapped) return null;
  const high = Number.parseInt(mapped[1], 16);
  const low = Number.parseInt(mapped[2], 16);
  return [high >>> 8, high & 255, low >>> 8, low & 255].join(".");
}

function isNonPublicIpv4(host: string): boolean {
  const octets = ipv4Octets(host);
  if (!octets) return false;
  const [a, b, c] = octets;
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 192 && b === 0 && c === 2) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  );
}

function isNonPublicIpv6(host: string): boolean {
  if (!host.includes(":")) return false;
  const mapped = mappedIpv4Host(host);
  if (mapped) return isNonPublicIpv4(mapped);
  return (
    host === "::" ||
    host === "::1" ||
    host === "0:0:0:0:0:0:0:1" ||
    host.startsWith("fc") ||
    host.startsWith("fd") ||
    /^(?:fe8|fe9|fea|feb)/i.test(host) ||
    host.startsWith("ff") ||
    host === "2001:db8::" ||
    host.startsWith("2001:db8:")
  );
}

function isPublicHttpsEndpoint(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return false;
    const host = url.hostname
      .toLowerCase()
      .replace(/^\[|\]$/g, "")
      .replace(/\.+$/, "");
    if (
      !host ||
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      isNonPublicIpv4(host) ||
      isNonPublicIpv6(host)
    ) return false;
    return true;
  } catch {
    return false;
  }
}

function hasEndpointQueryOrFragment(value: string): boolean {
  try {
    const url = new URL(value);
    return url.search.length > 0 || url.hash.length > 0;
  } catch {
    return false;
  }
}

function secretReferenceStatus(
  value: string | null,
  connectorId: string,
): "ABSENT" | "INVALID" | "CROSS_CONNECTOR" | "VALID" {
  if (value === null) return "ABSENT";
  if (!value.startsWith(SECRET_REFERENCE_PREFIX)) return "INVALID";
  const suffix = value.slice(SECRET_REFERENCE_PREFIX.length);
  if (!suffix || /[%?#\\]/.test(suffix)) return "INVALID";
  const segments = suffix.split("/");
  if (segments.length < 2 || segments.some(segment => !SECRET_REFERENCE_SEGMENT_RE.test(segment))) {
    return "INVALID";
  }
  return segments[0] === connectorId ? "VALID" : "CROSS_CONNECTOR";
}

function validDate(value: string | null): number | null {
  if (!value) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

export function evaluateConnectorGateway(
  manifest: ConnectorGatewayManifest,
  now = new Date(),
): ConnectorGatewayEvaluation {
  const blockers: GatewayBlocker[] = [];
  const add = (blocker: GatewayBlocker) => {
    if (!blockers.includes(blocker)) blockers.push(blocker);
  };
  const raw = manifest as unknown;

  if (manifest.contractVersion !== CONNECTOR_GATEWAY_CONTRACT_VERSION) add("CONTRACT_VERSION_UNSUPPORTED");
  if (!PROVIDER_ID_RE.test(manifest.providerId)) add("PROVIDER_IDENTIFIER_INVALID");
  if (!CONNECTOR_DOMAINS.includes(manifest.domain)) add("PROVIDER_DOMAIN_UNSUPPORTED");
  if (!(CONNECTOR_PROTOCOLS as readonly string[]).includes(manifest.protocol)) add("PROVIDER_PROTOCOL_UNSUPPORTED");
  if ((DEFERRED_CONNECTOR_IDS as readonly string[]).includes(manifest.providerId)) add("PROVIDER_DEFERRED");
  if (!manifest.officialProtocol) add("OFFICIAL_PROTOCOL_REQUIRED");
  if (manifest.tenantBinding !== "SERVER_CONTEXT_ONLY") add("TENANT_BINDING_INVALID");
  if (!CONNECTOR_ID_RE.test(manifest.connectorId)) add("CONNECTOR_IDENTIFIER_INVALID");
  if (hasForbiddenKey(raw, new Set(["tenantid", "tenant_id", "organizationid", "organization_id"]))) add("TENANT_IDENTIFIER_FORBIDDEN");
  if (hasForbiddenKey(raw, new Set(["token", "accesstoken", "refreshtoken", "secret", "apikey", "password"]))) add("INLINE_SECRET_FORBIDDEN");

  if (!isPublicHttpsEndpoint(manifest.endpoint.baseUrl)) add("ENDPOINT_NOT_PUBLIC_HTTPS");
  if (hasEndpointQueryOrFragment(manifest.endpoint.baseUrl)) add("ENDPOINT_QUERY_FRAGMENT_FORBIDDEN");
  if (manifest.endpoint.dnsPolicy !== "RESOLVE_AND_REJECT_PRIVATE_AT_CONNECT_TIME") add("DNS_RECHECK_REQUIRED");

  const requestedScopes = new Set(manifest.permissions.requestedScopes);
  const approvedScopes = new Set(manifest.permissions.approvedScopes);
  if ([...requestedScopes].some(scope => scope === "*" || scope.includes("*"))) add("SCOPE_WILDCARD_FORBIDDEN");
  if ([...requestedScopes].some(scope => !approvedScopes.has(scope))) add("SCOPE_NOT_APPROVED");
  if (manifest.permissions.writeMode === "EXPLICIT_WRITE" && !manifest.permissions.writeApprovalRef) add("WRITE_APPROVAL_REQUIRED");

  const requiresSignature = manifest.protocol === "SIGNED_WEBHOOK" || manifest.protocol === "SIGNED_EXPORT";
  if (requiresSignature && !manifest.security.signature.required) add("SIGNATURE_REQUIRED");
  if (
    manifest.security.signature.required &&
    !ALLOWED_SIGNATURE_ALGORITHMS.has(manifest.security.signature.algorithm)
  ) add("SIGNATURE_ALGORITHM_UNSUPPORTED");
  const signatureRef = secretReferenceStatus(
    manifest.security.signature.keyRef,
    manifest.connectorId,
  );
  const credentialRef = secretReferenceStatus(
    manifest.security.credentialRef,
    manifest.connectorId,
  );
  if (
    (manifest.security.signature.required && signatureRef !== "VALID") ||
    (!manifest.security.signature.required && signatureRef === "INVALID") ||
    (manifest.security.credentialType !== "NONE" && credentialRef !== "VALID") ||
    (manifest.security.credentialType === "NONE" && credentialRef === "INVALID")
  ) add("SECRET_REFERENCE_REQUIRED");
  if (signatureRef === "CROSS_CONNECTOR" || credentialRef === "CROSS_CONNECTOR") {
    add("SECRET_REFERENCE_SCOPE_INVALID");
  }

  if (!Number.isInteger(manifest.resilience.timeoutMs) || manifest.resilience.timeoutMs < 1_000 || manifest.resilience.timeoutMs > 30_000) add("TIMEOUT_OUT_OF_RANGE");
  if (!Number.isInteger(manifest.resilience.maxAttempts) || manifest.resilience.maxAttempts < 1 || manifest.resilience.maxAttempts > 5) add("RETRY_POLICY_INVALID");
  if (!manifest.resilience.respectRetryAfter) add("RETRY_AFTER_REQUIRED");
  const limit = manifest.resilience.rateLimit;
  if (
    !Number.isInteger(limit.requests) || limit.requests < 1 || limit.requests > 10_000 ||
    !Number.isInteger(limit.windowSeconds) || limit.windowSeconds < 1 || limit.windowSeconds > 3_600 ||
    !Number.isInteger(limit.maxConcurrency) || limit.maxConcurrency < 1 || limit.maxConcurrency > 50
  ) add("RATE_LIMIT_INVALID");

  const nowMs = now.getTime();
  if (manifest.security.credentialType === "OAUTH2") {
    const expiresAt = validDate(manifest.security.accessTokenExpiresAt);
    const refreshBefore = manifest.security.refreshBeforeSeconds;
    if (expiresAt === null || refreshBefore === null || !Number.isInteger(refreshBefore) || refreshBefore < 60 || refreshBefore > 86_400) {
      add("OAUTH_REFRESH_POLICY_REQUIRED");
    } else if (expiresAt - nowMs <= refreshBefore * 1_000) {
      add("TOKEN_REFRESH_REQUIRED");
    }
  }

  const testedAt = validDate(manifest.connectionTest.testedAt);
  if (manifest.connectionTest.status !== "PASS" || !manifest.connectionTest.receiptId) {
    add("CONNECTION_TEST_RECEIPT_REQUIRED");
  } else if (
    testedAt === null ||
    testedAt > nowMs + 5 * 60 * 1_000 ||
    nowMs - testedAt > MAX_CONNECTION_TEST_AGE_MS
  ) {
    add("CONNECTION_TEST_STALE");
  }

  if (manifest.admission.mode === "LIVE_VERIFIED" && !manifest.admission.verificationReceiptId) {
    add("LIVE_ADMISSION_RECEIPT_REQUIRED");
  }

  blockers.sort();
  if (blockers.includes("PROVIDER_DEFERRED")) return { state: "DEFERRED", ready: false, blockers };
  if (blockers.length > 0) return { state: "BLOCKED", ready: false, blockers };
  return {
    state: manifest.admission.mode === "LIVE_VERIFIED" ? "READY_LIVE" : "READY_SYNTHETIC",
    ready: true,
    blockers,
  };
}

export function nextConnectorRetryDelayMs(
  attempt: number,
  retryAfterSeconds: number | null,
  maximumMs = 60_000,
): number {
  const safeAttempt = Math.min(Math.max(Math.trunc(attempt), 1), 10);
  const exponentialMs = Math.min(1_000 * 2 ** (safeAttempt - 1), maximumMs);
  const retryAfterMs = retryAfterSeconds === null
    ? 0
    : Math.min(Math.max(Math.trunc(retryAfterSeconds), 0) * 1_000, maximumMs);
  return Math.max(exponentialMs, retryAfterMs);
}


