import { createHash } from "node:crypto";
import { generateKeyPair, SignJWT } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createZatcaSandboxClient } from "./zatcaSandbox";
import { getZatcaReadiness } from "./zatca";

const endpoint = "https://gw-fatoora.zatca.gov.sa/e-invoicing/developer-portal/compliance/invoices";
const config = {
  tenantId: "fixture-a", environment: "developer-portal" as const,
  sandboxUsername: "dummy-user", sandboxPassword: "dummy-pass",
};
// Synthetic stand-in for a reviewed file. The temporary local key authenticates
// the test review only. These tests do not generate a real invoice or CSID.
const reviewer = await generateKeyPair("EdDSA");
const uuid = "94b00b7d-dafb-418b-a8d1-e5f0ca941201";
const invoiceHash = Buffer.alloc(32, 7).toString("base64");
const signedXml = `<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"
  xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"
  xmlns:ds="http://www.w3.org/2000/09/xmldsig#">
  <cbc:UUID>${uuid}</cbc:UUID>
  <ds:Signature><ds:DigestValue>${invoiceHash}</ds:DigestValue>
  <ds:SignatureValue>${Buffer.alloc(64, 8).toString("base64")}</ds:SignatureValue></ds:Signature>
</Invoice>`;

async function fixture(claims: Record<string, unknown> = {}, xml = signedXml) {
  const now = Math.floor(Date.now() / 1000);
  const review = await new SignJWT({
    iss: "hrb:offline-fixture-review", aud: endpoint, sub: config.tenantId, exp: now + 60, iat: now,
    uuid, invoiceHash, xmlSha256: createHash("sha256").update(xml).digest("hex"),
    classification: "synthetic", signatureVerified: true, sdkValidation: "PASS", ...claims,
  }).setProtectedHeader({ typ: "hrb-zatca-fixture+jwt", alg: "EdDSA" }).sign(reviewer.privateKey);
  return { signedXml: xml, review, tenantId: config.tenantId };
}

const check = createZatcaSandboxClient(config, reviewer.publicKey);
const send = vi.fn<typeof fetch>();
const pass = { status: "PASS", warningMessages: [], errorMessages: [] };
beforeEach(() => {
  send.mockReset();
  vi.stubGlobal("fetch", send);
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("HRB_APP_SCOPE", "business");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Madar isolated ZATCA compliance client", () => {
  it("sends only the V2 envelope via the fixed developer portal and never returns a fiscal receipt", async () => {
    const input = await fixture();
    send.mockResolvedValue(Response.json({
      validationResults: pass, reportingStatus: "REPORTED", clearanceStatus: "CLEARED",
    }));
    expect(await check(input)).toEqual({
      status: "SANDBOX_PASS", environment: "developer-portal", productionSubmitted: false,
    });
    expect(send).toHaveBeenCalledTimes(1);
    const [url, request] = send.mock.calls[0];
    expect(url).toBe(endpoint);
    expect(request).toMatchObject({
      method: "POST", redirect: "error", credentials: "omit", cache: "no-store",
      headers: {
        Authorization: "Basic " + Buffer.from("dummy-user:dummy-pass").toString("base64"),
        "Accept-Version": "V2", "Accept-Language": "ar", "Content-Type": "application/json",
      },
    });
    expect(request?.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(String(request?.body))).toEqual({
      uuid, invoiceHash, invoice: Buffer.from(signedXml).toString("base64"),
    });
    expect(getZatcaReadiness({}).ready).toBe(false);
  });

  it.each([["production", "business"], ["test", "office"], ["test", ""], ["", "business"]])(
    "blocks runtime %s / %s before any transmission", async (mode, scope) => {
      vi.stubEnv("NODE_ENV", mode);
      vi.stubEnv("HRB_APP_SCOPE", scope);
      expect((await check(await fixture())).status).toBe("SCOPE_DENIED");
      expect(send).not.toHaveBeenCalled();
    },
  );

  it("rejects configuration overrides, missing credentials, bad credentials and a platform tenant", async () => {
    const doc = await fixture();
    for (const invalid of [
      { endpoint: "https://other.invalid/" }, { sandboxUsername: "dummy:other" },
      { sandboxPassword: "" }, { sandboxPassword: "x\ny" }, { tenantId: "platform" },
    ]) {
      const client = createZatcaSandboxClient({ ...config, ...invalid }, reviewer.publicKey);
      expect((await client(doc)).status).toBe("CONFIG_REQUIRED");
    }
    expect(send).not.toHaveBeenCalled();
  });

  it("rejects tenant swaps, untrusted signatures, altered bytes and client-supplied verification", async () => {
    const input = await fixture();
    expect((await check({ ...input, tenantId: "fixture-b" })).status).toBe("SCOPE_DENIED");
    const other = createZatcaSandboxClient(config, (await generateKeyPair("EdDSA")).publicKey);
    expect((await other(input)).status).toBe("UNVERIFIED");
    expect((await check({ ...input, signedXml: signedXml + " " })).status).toBe("FIXTURE_REJECTED");
    const extra = { ...input, verified: true };
    expect((await check(extra)).status).toBe("FIXTURE_REJECTED");
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    { sub: "fixture-b" }, { aud: "wrong-environment" }, { exp: 1 }, { iss: "unreviewed" },
    { classification: "accounting" }, { signatureVerified: false }, { sdkValidation: "WARNING" },
    { uuid: "no-uuid" }, { invoiceHash: "invalid" },
  ])("fails closed on invalid review %o", async claims => {
    expect((await check(await fixture(claims))).status).toBe("UNVERIFIED");
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    signedXml.replace(uuid, "other"), signedXml.replace(invoiceHash, "invalid"),
    signedXml.replace(/<ds:SignatureValue>.*<\/ds:SignatureValue>/, ""),
    "<!DOCTYPE Invoice>" + signedXml, "<html/>", signedXml + "\0",
  ])("rejects inconsistent XML at preflight", async xml => {
    expect((await check(await fixture({}, xml))).status).toBe("FIXTURE_REJECTED");
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    [200, { ...pass, warningMessages: [{ message: "private" }] }, "SANDBOX_REVIEW"],
    [202, { ...pass, status: "WARNING" }, "SANDBOX_REVIEW"],
    [200, { ...pass, errorMessages: [{ message: "private" }] }, "SANDBOX_REJECTED"],
    [400, { ...pass, status: "ERROR" }, "SANDBOX_REJECTED"],
    [400, pass, "INVALID_RESPONSE"], [200, { status: "PASS" }, "INVALID_RESPONSE"],
    [401, pass, "SANDBOX_AUTH_FAILED"], [403, pass, "SANDBOX_AUTH_FAILED"],
    [202, pass, "OUTCOME_UNKNOWN"], [302, pass, "OUTCOME_UNKNOWN"],
    [429, pass, "OUTCOME_UNKNOWN"], [503, pass, "OUTCOME_UNKNOWN"],
  ] as const)("interprets %i conservatively and does not echo responses", async (http, validationResults, status) => {
    send.mockResolvedValue(Response.json({ validationResults }, { status: http }));
    expect(await check(await fixture())).toEqual({ status, productionSubmitted: false, environment: "developer-portal" });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("rejects malformed or oversized bodies and redacts ambiguous timeouts without retrying", async () => {
    const doc = await fixture();
    send.mockResolvedValueOnce(new Response("not-json"))
      .mockResolvedValueOnce(new Response("{", { headers: { "content-type": "application/json" } }))
      .mockResolvedValueOnce(Response.json({ validationResults: pass, extra: "x".repeat(65536) }))
      .mockRejectedValueOnce(new Error("synthetic timeout " + config.sandboxPassword));
    for (let i = 0; i < 3; i++) expect((await check(doc)).status).toBe("INVALID_RESPONSE");
    expect(await check(doc)).toEqual({
      status: "OUTCOME_UNKNOWN", environment: "developer-portal", productionSubmitted: false,
    });
    expect(send).toHaveBeenCalledTimes(4);
  });
});
