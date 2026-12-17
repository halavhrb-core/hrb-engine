import { describe, expect, it } from "vitest";
import {
  CONNECTOR_GATEWAY_CONTRACT_VERSION,
  evaluateConnectorGateway,
  nextConnectorRetryDelayMs,
  type ConnectorGatewayManifest,
} from "./connector-gateway-contract";

function manifest(overrides: Partial<ConnectorGatewayManifest> = {}): ConnectorGatewayManifest {
  const base: ConnectorGatewayManifest = {
    contractVersion: CONNECTOR_GATEWAY_CONTRACT_VERSION,
    connectorId: "fleet-demo",
    providerId: "official-fleet-demo",
    domain: "FLEET",
    protocol: "HTTPS_API",
    officialProtocol: true,
    tenantBinding: "SERVER_CONTEXT_ONLY",
    endpoint: {
      baseUrl: "https://api.provider.example/v1",
      dnsPolicy: "RESOLVE_AND_REJECT_PRIVATE_AT_CONNECT_TIME",
    },
    permissions: {
      requestedScopes: ["vehicles.read"],
      approvedScopes: ["vehicles.read"],
      writeMode: "READ_ONLY",
      writeApprovalRef: null,
    },
    security: {
      credentialType: "OAUTH2",
      credentialRef: "secret://connector/fleet-demo/oauth",
      signature: { required: false, algorithm: "NONE", keyRef: null },
      accessTokenExpiresAt: "2026-10-18T12:00:00.000Z",
      refreshBeforeSeconds: 900,
    },
    resilience: {
      timeoutMs: 8_000,
      maxAttempts: 3,
      respectRetryAfter: true,
      rateLimit: { requests: 300, windowSeconds: 60, maxConcurrency: 5 },
    },
    connectionTest: {
      status: "PASS",
      receiptId: "receipt:test:fleet-demo",
      testedAt: "2026-10-17T09:55:00.000Z",
    },
    admission: { mode: "SYNTHETIC_ONLY", verificationReceiptId: null },
  };
  return { ...base, ...overrides };
}

const NOW = new Date("2026-10-17T10:00:00.000Z");

describe("connector gateway v1", () => {
  it("accepts a recent tenant-bound synthetic fleet contract", () => {
    expect(evaluateConnectorGateway(manifest(), NOW)).toEqual({
      state: "READY_SYNTHETIC",
      ready: true,
      blockers: [],
    });
  });

  it("rejects non-public endpoints and URL credentials", () => {
    const privateUrl = manifest({ endpoint: { baseUrl: "https://user:pass@127.0.0.1/api", dnsPolicy: "RESOLVE_AND_REJECT_PRIVATE_AT_CONNECT_TIME" } });
    expect(evaluateConnectorGateway(privateUrl, NOW).blockers).toContain("ENDPOINT_NOT_PUBLIC_HTTPS");
  });

  it.each([
    "https://localhost./api",
    "https://api.internal./v1",
    "https://[::ffff:127.0.0.1]/api",
    "https://[::]/api",
    "https://192.0.2.10/api",
    "https://[2001:db8::10]/api",
  ])("rejects normalized loopback, private and reserved endpoint %s", baseUrl => {
    const result = evaluateConnectorGateway(manifest({
      endpoint: {
        baseUrl,
        dnsPolicy: "RESOLVE_AND_REJECT_PRIVATE_AT_CONNECT_TIME",
      },
    }), NOW);

    expect(result.state).toBe("BLOCKED");
    expect(result.blockers).toContain("ENDPOINT_NOT_PUBLIC_HTTPS");
  });

  it("rejects query and fragment material in connector base URLs", () => {
    const result = evaluateConnectorGateway(manifest({
      endpoint: {
        baseUrl: "https://api.provider.example/v1?api_key=inline-secret#token",
        dnsPolicy: "RESOLVE_AND_REJECT_PRIVATE_AT_CONNECT_TIME",
      },
    }), NOW);

    expect(result.state).toBe("BLOCKED");
    expect(result.blockers).toContain("ENDPOINT_QUERY_FRAGMENT_FORBIDDEN");
  });

  it("rejects an unsupported runtime protocol before it can bypass signature policy", () => {
    const unsafe = manifest({
      protocol: "UNSIGNED_VENDOR" as ConnectorGatewayManifest["protocol"],
      admission: { mode: "LIVE_VERIFIED", verificationReceiptId: "receipt:live" },
    });
    const result = evaluateConnectorGateway(unsafe, NOW);

    expect(result.state).toBe("BLOCKED");
    expect(result.blockers).toContain("PROVIDER_PROTOCOL_UNSUPPORTED");
  });

  it("requires signed webhook evidence by secret reference", () => {
    const unsigned = manifest({
      protocol: "SIGNED_WEBHOOK",
      security: {
        ...manifest().security,
        signature: { required: false, algorithm: "NONE", keyRef: null },
      },
    });
    expect(evaluateConnectorGateway(unsigned, NOW).blockers).toContain("SIGNATURE_REQUIRED");
  });

  it("rejects credential and signature references owned by another connector", () => {
    const result = evaluateConnectorGateway(manifest({
      security: {
        ...manifest().security,
        credentialRef: "secret://connector/payroll-admin/oauth",
        signature: {
          required: true,
          algorithm: "HMAC_SHA256",
          keyRef: "secret://connector/warehouse-admin/webhook",
        },
      },
    }), NOW);

    expect(result.state).toBe("BLOCKED");
    expect(result.blockers).toContain("SECRET_REFERENCE_SCOPE_INVALID");
  });

  it.each([
    "secret://connector/fleet-demo/../payroll",
    "secret://connector/fleet-demo/%2e%2e/payroll",
    "secret://connector/fleet-demo//oauth",
    "secret://connector/fleet-demo/oauth?version=1",
  ])("rejects ambiguous secret reference %s", credentialRef => {
    const result = evaluateConnectorGateway(manifest({
      security: { ...manifest().security, credentialRef },
    }), NOW);

    expect(result.state).toBe("BLOCKED");
    expect(result.blockers).toContain("SECRET_REFERENCE_REQUIRED");
  });

  it("rejects non-canonical connector identifiers before secret lookup", () => {
    const result = evaluateConnectorGateway(manifest({
      connectorId: "fleet-demo/../payroll",
      security: {
        ...manifest().security,
        credentialRef: "secret://connector/fleet-demo/../payroll/oauth",
      },
    }), NOW);

    expect(result.blockers).toEqual(expect.arrayContaining([
      "CONNECTOR_IDENTIFIER_INVALID",
      "SECRET_REFERENCE_REQUIRED",
    ]));
  });

  it("rejects wildcard or unapproved scopes and unapproved writes", () => {
    const result = evaluateConnectorGateway(manifest({
      permissions: {
        requestedScopes: ["*", "vehicles.write"],
        approvedScopes: ["vehicles.read"],
        writeMode: "EXPLICIT_WRITE",
        writeApprovalRef: null,
      },
    }), NOW);
    expect(result.blockers).toEqual(expect.arrayContaining([
      "SCOPE_WILDCARD_FORBIDDEN",
      "SCOPE_NOT_APPROVED",
      "WRITE_APPROVAL_REQUIRED",
    ]));
  });

  it("bounds timeouts, retries, concurrency and Retry-After handling", () => {
    const result = evaluateConnectorGateway(manifest({
      resilience: {
        timeoutMs: 31_000,
        maxAttempts: 6,
        respectRetryAfter: false,
        rateLimit: { requests: 0, windowSeconds: 0, maxConcurrency: 51 },
      },
    }), NOW);
    expect(result.blockers).toEqual(expect.arrayContaining([
      "TIMEOUT_OUT_OF_RANGE",
      "RETRY_POLICY_INVALID",
      "RETRY_AFTER_REQUIRED",
      "RATE_LIMIT_INVALID",
    ]));
  });

  it("requires OAuth refresh before token expiry", () => {
    const result = evaluateConnectorGateway(manifest({
      security: { ...manifest().security, accessTokenExpiresAt: "2026-10-17T10:10:00.000Z" },
    }), NOW);
    expect(result.blockers).toContain("TOKEN_REFRESH_REQUIRED");
  });

  it("requires a recent connection receipt and a separate live-admission receipt", () => {
    const result = evaluateConnectorGateway(manifest({
      connectionTest: { status: "PASS", receiptId: "old", testedAt: "2026-10-16T09:00:00.000Z" },
      admission: { mode: "LIVE_VERIFIED", verificationReceiptId: null },
    }), NOW);
    expect(result.blockers).toEqual(expect.arrayContaining([
      "CONNECTION_TEST_STALE",
      "LIVE_ADMISSION_RECEIPT_REQUIRED",
    ]));
  });

  it("rejects caller-supplied tenant identifiers and inline secrets", () => {
    const unsafe = manifest() as ConnectorGatewayManifest & { tenantId: string; apiKey: string };
    unsafe.tenantId = "tenant-a";
    unsafe.apiKey = "inline-value";
    const result = evaluateConnectorGateway(unsafe, NOW);
    expect(result.blockers).toEqual(expect.arrayContaining([
      "TENANT_IDENTIFIER_FORBIDDEN",
      "INLINE_SECRET_FORBIDDEN",
    ]));
  });

  it.each([
    "Google_Maps",
    "google_maps?billing=enabled",
    "google_maps/../official-fleet-demo",
    "google maps",
  ])("rejects non-canonical provider id %s before deferred-provider routing", providerId => {
    const result = evaluateConnectorGateway(manifest({ providerId }), NOW);
    expect(result.state).toBe("BLOCKED");
    expect(result.blockers).toContain("PROVIDER_IDENTIFIER_INVALID");
  });

  it("keeps Google Maps deferred even with an otherwise valid manifest", () => {
    const result = evaluateConnectorGateway(manifest({ providerId: "google_maps" }), NOW);
    expect(result.state).toBe("DEFERRED");
    expect(result.ready).toBe(false);
  });

  it("uses Retry-After when it is longer and caps corrupt attempts", () => {
    expect(nextConnectorRetryDelayMs(2, 10)).toBe(10_000);
    expect(nextConnectorRetryDelayMs(999, null)).toBe(60_000);
  });
});


