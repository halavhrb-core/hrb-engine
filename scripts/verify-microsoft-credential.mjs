#!/usr/bin/env node
/**
 * Verifies the Microsoft application credential from the server shell, with no
 * user interaction and no database access.
 *
 * Purpose: the reported MICROSOFT_TOKEN_HTTP=401 / INVALID_CLIENT could only be
 * observed by asking a person to attempt an interactive sign-in. This script
 * establishes the exact cause directly, so an operator can fix the right thing
 * on the first attempt.
 *
 * Usage on the deployment host:
 *   MICROSOFT_CLIENT_ID=... MICROSOFT_TENANT_ID=... MICROSOFT_CLIENT_SECRET=... \
 *     node scripts/verify-microsoft-credential.mjs
 *
 * The secret is read from the environment only, is transmitted solely to
 * login.microsoftonline.com over TLS, and is never printed.
 *
 * Exit codes:  0 credential accepted | 1 credential rejected | 2 bad invocation
 */

const clientId = (process.env.MICROSOFT_CLIENT_ID ?? "").trim();
const tenantId = (process.env.MICROSOFT_TENANT_ID ?? "").trim();
const clientSecret = (process.env.MICROSOFT_CLIENT_SECRET ?? "").trim();

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function fail(message, hint) {
  console.error(`[verify] ${message}`);
  if (hint) console.error(`[verify] ${hint}`);
  process.exit(2);
}

if (!clientId) fail("MICROSOFT_CLIENT_ID is not set");
if (!tenantId) fail("MICROSOFT_TENANT_ID is not set");
if (!clientSecret) {
  fail(
    "MICROSOFT_CLIENT_SECRET is not set",
    "Set the secret VALUE from Entra > Certificates & secrets, not the Secret ID.",
  );
}
if (!UUID.test(clientId)) fail("MICROSOFT_CLIENT_ID is not a valid GUID");
if (!UUID.test(tenantId)) {
  fail(
    "MICROSOFT_TENANT_ID is not a valid GUID",
    "Client-credentials verification requires a concrete tenant GUID, not 'common' or 'consumers'.",
  );
}

// Non-sensitive fingerprint: length and last four characters only. This lets an
// operator confirm which secret the process holds without exposing it.
const fingerprint = `len=${clientSecret.length} tail=****${clientSecret.slice(-4)}`;

console.log(`[verify] tenant   ${tenantId}`);
console.log(`[verify] client   ${clientId}`);
console.log(`[verify] secret   ${fingerprint}`);

const endpoint = `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`;

let response;
try {
  response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "client_credentials",
      scope: "https://graph.microsoft.com/.default",
    }),
    signal: AbortSignal.timeout(15_000),
  });
} catch (error) {
  console.error(`[verify] NETWORK_UNREACHABLE — could not reach ${endpoint}`);
  console.error(`[verify] ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

const body = await response.json().catch(() => ({}));

if (response.ok && body.access_token) {
  console.log("[verify] RESULT   CREDENTIAL_VALID");
  console.log("[verify] Microsoft accepted this client id and secret pair.");
  console.log("[verify] NOTE     This proves the credential only. Interactive");
  console.log("[verify]          sign-in additionally requires the redirect URI");
  console.log("[verify]          to be registered and consent to be granted.");
  process.exit(0);
}

const description = body.error_description ?? "";
const aadsts = /AADSTS\d+/.exec(description)?.[0] ?? null;

const GUIDANCE = {
  AADSTS7000215: [
    "INVALID_CLIENT_SECRET",
    "The secret VALUE does not match any secret registered for this application.",
    "Create a new secret in Entra > Certificates & secrets, copy the Value column",
    "at creation time (it is shown only once), and set MICROSOFT_CLIENT_SECRET to it.",
  ],
  AADSTS7000222: [
    "EXPIRED_CLIENT_SECRET",
    "The registered secret has expired.",
    "Create a replacement secret and update MICROSOFT_CLIENT_SECRET.",
  ],
  AADSTS7000218: [
    "MISSING_CLIENT_SECRET",
    "The request carried no client secret.",
    "Confirm MICROSOFT_CLIENT_SECRET is present in the service environment.",
  ],
  AADSTS700016: [
    "APPLICATION_NOT_FOUND",
    "No application with this client id exists in the specified tenant.",
    "Check that the client id and tenant id refer to the same registration.",
  ],
  AADSTS900023: [
    "TENANT_NOT_FOUND",
    "Microsoft could not resolve this tenant identifier.",
    "Use the Directory (tenant) ID from the Entra overview page.",
  ],
  // Observed live: returned when the tenant GUID does not exist in this cloud.
  AADSTS90002: [
    "TENANT_NOT_FOUND",
    "Microsoft reports this tenant does not exist in the target cloud.",
    "Use the Directory (tenant) ID from the Entra overview page, and confirm the",
    "tenant has an active subscription in the commercial cloud.",
  ],
};

const guidance = aadsts ? GUIDANCE[aadsts] : undefined;

console.error(`[verify] RESULT   ${guidance ? guidance[0] : "UNEXPECTED_REJECTION"}`);
console.error(`[verify] http     ${response.status}`);
console.error(`[verify] error    ${body.error ?? "(none)"}`);
console.error(`[verify] aadsts   ${aadsts ?? "(none)"}`);
if (guidance) {
  for (const line of guidance.slice(1)) console.error(`[verify] ${line}`);
} else if (description) {
  console.error(`[verify] detail   ${description.slice(0, 300)}`);
}
process.exit(1);
