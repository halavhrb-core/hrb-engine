import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const sandbox = "https://gw-fatoora.zatca.gov.sa/e-invoicing/developer-portal/invoices/";

function isCanonicalBase64(value) {
  return typeof value === "string" && value.length > 0 &&
    Buffer.from(value, "base64").toString("base64") === value;
}

// The official SDK produces invoice, invoiceHash and uuid together.
// Keep the exact issued bytes: reserializing signed XML invalidates its signature.
export async function submitSandbox(mode, request, credentials, send = fetch) {
  if (mode !== "reporting" && mode !== "clearance") throw new Error("Invalid submission mode");
  if (!request || !isCanonicalBase64(request.invoice) || !isCanonicalBase64(request.invoiceHash) ||
      Buffer.from(request.invoiceHash, "base64").length !== 32 ||
      typeof request.uuid !== "string" ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(request.uuid)) {
    throw new Error("Expected an SDK-generated invoice request");
  }
  const { token, secret } = credentials;
  if (!token?.trim() || !secret?.trim()) throw new Error("Missing sandbox CSID credentials");
  const reporting = mode === "reporting";
  const response = await send(sandbox + mode + "/single", {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(30000),
    headers: {
      Authorization: "Basic " + Buffer.from(token + ":" + secret).toString("base64"),
      "Accept-Version": "V2", "Clearance-Status": reporting ? "0" : "1",
      "Accept-Language": "en", Accept: "application/json", "Content-Type": "application/json"
    },
    body: JSON.stringify({ uuid: request.uuid, invoiceHash: request.invoiceHash, invoice: request.invoice })
  });
  const result = await response.json().catch(() => null);
  const status = reporting ? result?.reportingStatus : result?.clearanceStatus;
  const accepted = [200, 202].includes(response.status) &&
    status === (reporting ? "REPORTED" : "CLEARED") &&
    result?.validationResults?.status !== "ERROR" &&
    (reporting || isCanonicalBase64(result?.clearedInvoice));
  return { accepted, httpStatus: response.status, result };
}

// Supply test documents only. stdout is the receipt, including the returned cleared XML.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [, , mode, file] = process.argv;
    if (!file) throw new Error("Usage: node scripts/zatca-sandbox.mjs reporting|clearance SDK-request.json");
    const request = JSON.parse(await readFile(file, "utf8"));
    const receipt = await submitSandbox(mode, request, {
      token: process.env.ZATCA_SANDBOX_TOKEN, secret: process.env.ZATCA_SANDBOX_SECRET
    });
    process.stdout.write(JSON.stringify(receipt) + "\n");
    if (!receipt.accepted) process.exitCode = 1;
  } catch (error) {
    // Parsing errors may contain input bytes. Keep documents and credentials out of stderr.
    console.error(error instanceof SyntaxError ? "Invalid SDK request JSON" : error.message);
    process.exitCode = 1;
  }
}
