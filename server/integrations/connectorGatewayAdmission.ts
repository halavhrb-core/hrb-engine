import { z } from "zod";
import {
  CONNECTOR_DOMAINS,
  CONNECTOR_GATEWAY_CONTRACT_VERSION,
  CONNECTOR_PROTOCOLS,
  evaluateConnectorGateway,
  type ConnectorGatewayManifest,
} from "../../shared/connector-gateway-contract";

const nullableReference = z.string().trim().min(1).max(256).nullable();

export const connectorGatewaySyntheticInputSchema = z.object({
  connectorId: z.string().trim().min(2).max(64)
    .regex(/^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])$/, "Connector id must be canonical").or(z.literal("x")),
  providerId: z.string().trim().min(2).max(64)
    .regex(/^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])$/, "Provider id must be canonical").or(z.literal("x")),
  domain: z.enum(CONNECTOR_DOMAINS),
  protocol: z.enum(CONNECTOR_PROTOCOLS),
  officialProtocol: z.boolean(),
  endpoint: z.object({
    baseUrl: z.string().trim().url().max(2_048).refine(value => {
      const url = new URL(value);
      return url.search.length === 0 && url.hash.length === 0;
    }, "Connector base URL must not contain query or fragment material"),
    dnsPolicy: z.literal("RESOLVE_AND_REJECT_PRIVATE_AT_CONNECT_TIME"),
  }).strict(),
  permissions: z.object({
    requestedScopes: z.array(z.string().trim().min(1).max(128)).max(50),
    approvedScopes: z.array(z.string().trim().min(1).max(128)).max(50),
    writeMode: z.enum(["READ_ONLY", "EXPLICIT_WRITE"]),
    writeApprovalRef: nullableReference,
  }).strict(),
  security: z.object({
    credentialType: z.enum(["OAUTH2", "API_KEY", "MTLS", "NONE"]),
    credentialRef: nullableReference,
    signature: z.object({
      required: z.boolean(),
      algorithm: z.enum(["HMAC_SHA256", "ED25519", "NONE"]),
      keyRef: nullableReference,
    }).strict(),
    accessTokenExpiresAt: z.string().trim().min(1).max(64).nullable(),
    refreshBeforeSeconds: z.number().int().min(0).max(86_400).nullable(),
  }).strict(),
  resilience: z.object({
    timeoutMs: z.number().int(),
    maxAttempts: z.number().int(),
    respectRetryAfter: z.boolean(),
    rateLimit: z.object({
      requests: z.number().int(),
      windowSeconds: z.number().int(),
      maxConcurrency: z.number().int(),
    }).strict(),
  }).strict(),
  connectionTest: z.object({
    status: z.enum(["PASS", "FAIL", "NOT_RUN"]),
    receiptId: nullableReference,
    testedAt: z.string().trim().min(1).max(64).nullable(),
  }).strict(),
}).strict();

export type ConnectorGatewaySyntheticInput = z.infer<typeof connectorGatewaySyntheticInputSchema>;

export function evaluateSyntheticConnectorGateway(
  input: ConnectorGatewaySyntheticInput,
  now = new Date(),
) {
  const manifest: ConnectorGatewayManifest = {
    ...input,
    contractVersion: CONNECTOR_GATEWAY_CONTRACT_VERSION,
    tenantBinding: "SERVER_CONTEXT_ONLY",
    admission: {
      mode: "SYNTHETIC_ONLY",
      verificationReceiptId: null,
    },
  };
  const evaluation = evaluateConnectorGateway(manifest, now);

  return {
    contractVersion: CONNECTOR_GATEWAY_CONTRACT_VERSION,
    tenantBinding: "SERVER_CONTEXT_ONLY" as const,
    admissionMode: "SYNTHETIC_ONLY" as const,
    evaluation,
    providerContacted: false as const,
    persisted: false as const,
    liveAdmissionAuthorized: false as const,
  };
}


