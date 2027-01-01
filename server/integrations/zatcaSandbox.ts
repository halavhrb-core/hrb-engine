/**
 * Isolated Madar development client. No HTTP route, accounting access,
 * production credential fallbacks, reporting, clearance, or automatic retries.
 * ZATCA Developer Portal User Manual §2.3.10.2 (pp.29–33), p.68:
 * https://zatca.gov.sa/en/E-Invoicing/Introduction/Guidelines/Documents/DEVELOPER-PORTAL-MANUAL.pdf
 * Updated gateway: https://zatca1.discourse.group/t/7836
 */
import { createHash } from "node:crypto";
import { jwtVerify, type CryptoKey } from "jose";
import { z } from "zod";

const endpoint = "https://gw-fatoora.zatca.gov.sa/e-invoicing/developer-portal/compliance/invoices";
const tenant = z.string().regex(/^[A-Za-z0-9_-]{1,96}$/).refine(value => value !== "platform");
const configSchema = z.strictObject({
  environment: z.literal("developer-portal"),
  tenantId: tenant,
  // Only the dummy credentials for the sandbox's Authorize dialog.
  sandboxUsername: z.string().min(1).max(16_384).regex(/^[!-9;-~]+$/),
  sandboxPassword: z.string().min(1).max(1024).regex(/^[!-~]+$/),
});
const fixtureSchema = z.strictObject({
  tenantId: tenant,
  signedXml: z.string().min(1).max(1_048_576),
  review: z.string().min(1).max(4096),
});

// HRB's own signed fixture approval. The independent offline reviewer must
// validate the XML signature, schema and SDK invoice hash on synthetic data.
// This is NOT a token from ZATCA. Pinning the complete file bytes separately
// prevents substituting an attachment excluded by XML canonicalization.
const receiptSchema = z.object({
  classification: z.literal("synthetic"),
  signatureVerified: z.literal(true),
  sdkValidation: z.literal("PASS"),
  xmlSha256: z.string().regex(/^[a-f0-9]{64}$/),
  uuid: z.uuid(),
  invoiceHash: z.string().length(44).refine(value => {
    const bytes = Buffer.from(value, "base64");
    return bytes.length === 32 && bytes.toString("base64") === value;
  }),
});

export type ZatcaSandboxSettings = z.infer<typeof configSchema>;
export type ZatcaSandboxFixture = z.infer<typeof fixtureSchema>;
type Status = "SCOPE_DENIED" | "CONFIG_REQUIRED" | "FIXTURE_REJECTED" | "UNVERIFIED"
  | "SANDBOX_PASS" | "SANDBOX_REVIEW" | "SANDBOX_REJECTED"
  | "SANDBOX_AUTH_FAILED" | "INVALID_RESPONSE" | "OUTCOME_UNKNOWN";
function result(status: Status) {
  return { environment: "developer-portal", productionSubmitted: false, status } as const;
}

async function validateFixture(input: ZatcaSandboxFixture, reviewer: CryptoKey) {
  const { payload } = await jwtVerify(input.review, reviewer, {
    algorithms: ["EdDSA"], typ: "hrb-zatca-fixture+jwt",
    issuer: "hrb:offline-fixture-review", audience: endpoint, subject: input.tenantId,
    requiredClaims: ["iat", "exp"], maxTokenAge: "15m",
  });
  const receipt = receiptSchema.parse(payload);
  const xml = input.signedXml;
  const bytes = Buffer.from(xml, "utf8");
  if (bytes.length > 1_048_576 || bytes.toString("utf8") !== xml ||
      createHash("sha256").update(bytes).digest("hex") !== receipt.xmlSha256) return null;

  // Defensive format preflight for reviewed UBL fixtures, not an XML verifier.
  if (/<!DOCTYPE|<!ENTITY|\0/i.test(xml) ||
      !/^\s*(?:<\?xml[^?]*\?>\s*)?<Invoice[\s>]/.test(xml) || !/<\/Invoice>\s*$/.test(xml) ||
      !xml.includes("urn:oasis:names:specification:ubl:schema:xsd:Invoice-2") ||
      !xml.includes(`<cbc:UUID>${receipt.uuid}</cbc:UUID>`) ||
      !xml.includes(`<ds:DigestValue>${receipt.invoiceHash}</ds:DigestValue>`) ||
      !/<ds:SignatureValue>\s*[A-Za-z0-9+/=]+\s*<\/ds:SignatureValue>/.test(xml)) return null;
  return { uuid: receipt.uuid, invoiceHash: receipt.invoiceHash, invoice: bytes.toString("base64") };
}

const validationSchema = z.object({
  validationResults: z.object({
    status: z.enum(["PASS", "WARNING", "ERROR"]),
    warningMessages: z.array(z.unknown()),
    errorMessages: z.array(z.unknown()),
  }),
});

async function interpret(response: Response): Promise<ReturnType<typeof result>> {
  if (response.redirected || (response.url && response.url !== endpoint)) return result("INVALID_RESPONSE");
  if (response.status === 401 || response.status === 403) return result("SANDBOX_AUTH_FAILED");
  if (![200, 202, 400].includes(response.status)) return result("OUTCOME_UNKNOWN");
  if (!response.body || !/^application\/json(?:\s*;|$)/i.test(response.headers.get("content-type") ?? "")) {
    return result("INVALID_RESPONSE");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, text = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 65_536) return result("INVALID_RESPONSE");
      text += decoder.decode(value, { stream: true });
    }
    const parsed = validationSchema.safeParse(JSON.parse(text + decoder.decode()));
    if (!parsed.success) return result("INVALID_RESPONSE");
    const checks = parsed.data.validationResults;
    if (checks.status === "ERROR" || checks.errorMessages.length) return result("SANDBOX_REJECTED");
    if (response.status === 400) return result("INVALID_RESPONSE");
    if (checks.status === "WARNING" || checks.warningMessages.length) return result("SANDBOX_REVIEW");
    return result(response.status === 200 ? "SANDBOX_PASS" : "OUTCOME_UNKNOWN");
  } finally {
    reader.releaseLock();
  }
}

/**
 * Supply trusted server settings and a pinned offline review public key,
 * never either from the fixture or from request parameters. Only the three
 * official fields leave this client. Never interpret a sandbox result as a
 * tax receipt. The caller must reconcile ambiguous outcomes before retrying.
 */
export function createZatcaSandboxClient(settings: ZatcaSandboxSettings, reviewer: CryptoKey) {
  const config = configSchema.safeParse(settings);
  return async function checkCompliance(fixture: ZatcaSandboxFixture) {
    if (process.env.HRB_APP_SCOPE !== "business" ||
        !["test", "development"].includes(process.env.NODE_ENV ?? "")) return result("SCOPE_DENIED");
    if (!config.success || reviewer?.type !== "public" || reviewer.algorithm?.name !== "Ed25519") {
      return result("CONFIG_REQUIRED");
    }
    const input = fixtureSchema.safeParse(fixture);
    if (!input.success) return result("FIXTURE_REJECTED");
    const { tenantId, sandboxUsername, sandboxPassword } = config.data;
    if (input.data.tenantId !== tenantId) return result("SCOPE_DENIED");
    let document;
    try {
      document = await validateFixture(input.data, reviewer);
      if (!document) return result("FIXTURE_REJECTED");
    } catch {
      return result("UNVERIFIED");
    }

    let response: Response | undefined;
    try {
      response = await fetch(endpoint, {
        method: "POST", redirect: "error", credentials: "omit", cache: "no-store",
        signal: AbortSignal.timeout(10_000),
        headers: {
          Authorization: "Basic " + Buffer.from(sandboxUsername + ":" + sandboxPassword).toString("base64"),
          "Accept-Version": "V2", "Accept-Language": "ar",
          Accept: "application/json", "Content-Type": "application/json",
        },
        body: JSON.stringify(document),
      });
      return await interpret(response);
    } catch (error) {
      return result(error instanceof SyntaxError ? "INVALID_RESPONSE" : "OUTCOME_UNKNOWN");
    } finally {
      await response?.body?.cancel().catch(() => {});
    }
  };
}
