import { describe, expect, it } from "vitest";
import {
  connectorGatewaySyntheticInputSchema,
  evaluateSyntheticConnectorGateway,
} from "./connectorGatewayAdmission";

function validInput() {
  return {
    connectorId: "fleet-demo",
    providerId: "official-fleet-demo",
    domain: "FLEET" as const,
    protocol: "HTTPS_API" as const,
    officialProtocol: true,
    endpoint: {
      baseUrl: "https://api.provider.example/v1",
      dnsPolicy: "RESOLVE_AND_REJECT_PRIVATE_AT_CONNECT_TIME" as const,
    },
    permissions: {
      requestedScopes: ["vehicles.read"],
      approvedScopes: ["vehicles.read"],
      writeMode: "READ_ONLY" as const,
      writeApprovalRef: null,
    },
    security: {
      credentialType: "NONE" as const,
      credentialRef: null,
      signature: { required: false, algorithm: "NONE" as const, keyRef: null },
      accessTokenExpiresAt: null,
      refreshBeforeSeconds: null,
    },
    resilience: {
      timeoutMs: 5_000,
      maxAttempts: 3,
      respectRetryAfter: true,
      rateLimit: { requests: 100, windowSeconds: 60, maxConcurrency: 5 },
    },
    connectionTest: {
      status: "PASS" as const,
      receiptId: "synthetic-receipt-1",
      testedAt: "2026-10-20T07:45:00.000Z",
    },
  };
}

describe("connector gateway synthetic server admission", () => {
  it("mounts a valid manifest only as a side-effect-free synthetic assessment", () => {
    const parsed = connectorGatewaySyntheticInputSchema.parse(validInput());
    const result = evaluateSyntheticConnectorGateway(parsed, new Date("2026-10-20T08:00:00.000Z"));

    expect(result.evaluation).toEqual({ state: "READY_SYNTHETIC", ready: true, blockers: [] });
    expect(result).toMatchObject({
      tenantBinding: "SERVER_CONTEXT_ONLY",
      admissionMode: "SYNTHETIC_ONLY",
      providerContacted: false,
      persisted: false,
      liveAdmissionAuthorized: false,
    });
  });

  it.each(["tenantId", "tenant_id", "organizationId", "organization_id", "admission", "contractVersion"])(
    "rejects caller-controlled authority field %s",
    field => {
      expect(connectorGatewaySyntheticInputSchema.safeParse({ ...validInput(), [field]: "forbidden" }).success).toBe(false);
    },
  );

  it("retains fail-closed endpoint evaluation without opening a network path", () => {
    const parsed = connectorGatewaySyntheticInputSchema.parse({
      ...validInput(),
      endpoint: {
        ...validInput().endpoint,
        baseUrl: "https://127.0.0.1/private",
      },
    });
    const result = evaluateSyntheticConnectorGateway(parsed, new Date("2026-10-20T08:00:00.000Z"));

    expect(result.evaluation.state).toBe("BLOCKED");
    expect(result.evaluation.blockers).toContain("ENDPOINT_NOT_PUBLIC_HTTPS");
    expect(result.providerContacted).toBe(false);
  });

  it.each([
    "https://localhost./private",
    "https://api.local./private",
    "https://[::ffff:127.0.0.1]/private",
  ])("keeps normalized non-public endpoint %s side-effect-free and blocked", baseUrl => {
    const parsed = connectorGatewaySyntheticInputSchema.parse({
      ...validInput(),
      endpoint: { ...validInput().endpoint, baseUrl },
    });
    const result = evaluateSyntheticConnectorGateway(
      parsed,
      new Date("2026-10-20T08:00:00.000Z"),
    );

    expect(result.evaluation.state).toBe("BLOCKED");
    expect(result.evaluation.blockers).toContain("ENDPOINT_NOT_PUBLIC_HTTPS");
    expect(result.providerContacted).toBe(false);
    expect(result.persisted).toBe(false);
  });

  it("rejects query and fragment material at the mounted input boundary", () => {
    const result = connectorGatewaySyntheticInputSchema.safeParse({
      ...validInput(),
      endpoint: {
        ...validInput().endpoint,
        baseUrl: "https://api.provider.example/v1?api_key=inline-secret#token",
      },
    });

    expect(result.success).toBe(false);
  });

  it.each([
    "Fleet-Demo",
    "fleet/demo",
    "fleet-demo?secret=1",
    "fleet-demo/../payroll",
  ])("rejects non-canonical connector id %s at the mounted boundary", connectorId => {
    const result = connectorGatewaySyntheticInputSchema.safeParse({
      ...validInput(),
      connectorId,
    });

    expect(result.success).toBe(false);
  });

  it.each([
    "Google_Maps",
    "google_maps?billing=enabled",
    "google_maps/../official-fleet-demo",
    "google maps",
  ])("rejects non-canonical provider id %s at the mounted boundary", providerId => {
    const result = connectorGatewaySyntheticInputSchema.safeParse({
      ...validInput(),
      providerId,
    });
    expect(result.success).toBe(false);
  });

  it("keeps Google Maps explicitly deferred", () => {
    const parsed = connectorGatewaySyntheticInputSchema.parse({
      ...validInput(),
      providerId: "google_maps",
    });
    const result = evaluateSyntheticConnectorGateway(parsed, new Date("2026-10-20T08:00:00.000Z"));

    expect(result.evaluation.state).toBe("DEFERRED");
    expect(result.evaluation.blockers).toContain("PROVIDER_DEFERRED");
    expect(result.liveAdmissionAuthorized).toBe(false);
  });
});


