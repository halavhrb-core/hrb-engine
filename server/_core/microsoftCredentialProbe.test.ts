import { describe, expect, it } from "vitest";
import { probeMicrosoftCredential } from "./microsoftCredentialProbe";

/**
 * The probe must turn Microsoft's opaque 401 into a precise, actionable cause.
 * These tests drive it with the exact response shapes Microsoft returns, using
 * an injected fetch so no network call occurs.
 */

const CLIENT_ID = "11111111-2222-4333-8444-555555555555";
const TENANT_ID = "66666666-7777-4888-8999-aaaaaaaaaaaa";
const SECRET = "test-secret-value";

function respondWith(status: number, body: unknown): typeof fetch {
  return (async () =>
    ({
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
    }) as unknown as Response) as unknown as typeof fetch;
}

describe("microsoft credential probe", () => {
  it("reports a valid credential when Microsoft issues a token", async () => {
    const result = await probeMicrosoftCredential(
      CLIENT_ID,
      SECRET,
      TENANT_ID,
      respondWith(200, { access_token: "token-value", expires_in: 3599 }),
    );
    expect(result.credentialValid).toBe(true);
    expect(result.code).toBe("CREDENTIAL_VALID");
  });

  it("states plainly that a valid credential does not prove interactive sign-in", async () => {
    const result = await probeMicrosoftCredential(
      CLIENT_ID,
      SECRET,
      TENANT_ID,
      respondWith(200, { access_token: "token-value" }),
    );
    expect(result.message).toContain("لا يثبت اكتمال تسجيل الدخول التفاعلي");
  });

  it("identifies a wrong secret value from AADSTS7000215", async () => {
    const result = await probeMicrosoftCredential(
      CLIENT_ID,
      SECRET,
      TENANT_ID,
      respondWith(401, {
        error: "invalid_client",
        error_description:
          "AADSTS7000215: Invalid client secret provided. Ensure the secret being sent in the request is the client secret value, not the client secret ID.",
      }),
    );
    expect(result.code).toBe("INVALID_CLIENT_SECRET");
    expect(result.aadstsCode).toBe("AADSTS7000215");
    expect(result.credentialValid).toBe(false);
    expect(result.remediation).toContain("Value");
  });

  it("distinguishes an expired secret from a wrong secret", async () => {
    const result = await probeMicrosoftCredential(
      CLIENT_ID,
      SECRET,
      TENANT_ID,
      respondWith(401, {
        error: "invalid_client",
        error_description: "AADSTS7000222: The provided client secret keys for app are expired.",
      }),
    );
    expect(result.code).toBe("EXPIRED_CLIENT_SECRET");
  });

  it("distinguishes a missing application from a credential problem", async () => {
    const result = await probeMicrosoftCredential(
      CLIENT_ID,
      SECRET,
      TENANT_ID,
      respondWith(400, {
        error: "unauthorized_client",
        error_description: "AADSTS700016: Application with identifier was not found in the directory.",
      }),
    );
    expect(result.code).toBe("APPLICATION_NOT_FOUND");
  });

  it("distinguishes an unresolvable tenant", async () => {
    const result = await probeMicrosoftCredential(
      CLIENT_ID,
      SECRET,
      TENANT_ID,
      respondWith(400, {
        error: "invalid_request",
        error_description: "AADSTS900023: Specified tenant identifier is neither a valid DNS name, nor a valid external domain.",
      }),
    );
    expect(result.code).toBe("TENANT_NOT_FOUND");
  });

  it("separates a consent gap from an invalid credential", async () => {
    const result = await probeMicrosoftCredential(
      CLIENT_ID,
      SECRET,
      TENANT_ID,
      respondWith(400, { error: "invalid_grant", error_description: "consent required" }),
    );
    expect(result.code).toBe("INSUFFICIENT_GRANT");
  });

  it("refuses to probe when no secret is configured, without contacting Microsoft", async () => {
    let called = false;
    const spy = (async () => {
      called = true;
      return {} as Response;
    }) as unknown as typeof fetch;
    const result = await probeMicrosoftCredential(CLIENT_ID, "", TENANT_ID, spy);
    expect(result.code).toBe("MISSING_CLIENT_SECRET");
    expect(called).toBe(false);
  });

  it("reports network unreachability rather than blaming the credential", async () => {
    const failing = (async () => {
      throw new Error("ENOTFOUND");
    }) as unknown as typeof fetch;
    const result = await probeMicrosoftCredential(CLIENT_ID, SECRET, TENANT_ID, failing);
    expect(result.code).toBe("NETWORK_UNREACHABLE");
  });

  it("never returns the secret value in any field", async () => {
    const result = await probeMicrosoftCredential(
      CLIENT_ID,
      SECRET,
      TENANT_ID,
      respondWith(401, {
        error: "invalid_client",
        error_description: "AADSTS7000215: Invalid client secret provided.",
      }),
    );
    expect(JSON.stringify(result)).not.toContain(SECRET);
  });

  it("captures the full AADSTS code without truncating a longer identifier", async () => {
    // A digit-bounded pattern would clip AADSTS7000215 to AADSTS700021 and
    // silently misreport the cause. Assert the whole code survives.
    const result = await probeMicrosoftCredential(
      CLIENT_ID,
      SECRET,
      TENANT_ID,
      respondWith(401, {
        error: "invalid_client",
        error_description: "AADSTS7000215: Invalid client secret provided.",
      }),
    );
    expect(result.aadstsCode).toBe("AADSTS7000215");
  });

  it("classifies an unmapped rejection without asserting a false cause", async () => {
    const result = await probeMicrosoftCredential(
      CLIENT_ID,
      SECRET,
      TENANT_ID,
      respondWith(500, { error: "temporarily_unavailable", error_description: "service issue" }),
    );
    expect(result.code).toBe("UNEXPECTED_REJECTION");
    expect(result.credentialValid).toBe(false);
  });
});
