import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { submitSandbox } from "../../scripts/zatca-sandbox.mjs";

import { makeSandboxInvoice } from "./zatcaSandboxInvoice.mjs";

const execute = promisify(execFile);

export function sandboxAvailable(tenantId, env = process.env) {
  return Boolean(tenantId && env.NODE_ENV !== "production" &&
    env.ZATCA_SANDBOX_ENABLED === "true" && String(tenantId) === env.ZATCA_SANDBOX_TENANT_ID);
}

// Only operator-selected SDK test samples are accepted. The browser cannot supply
// XML, paths, signing keys, target URLs, or taxpayer data.
export async function runSandboxSample(mode, tenantId, env = process.env, run = execute, transmit = submitSandbox) {
  if (!sandboxAvailable(tenantId, env)) throw new Error("التجربة غير مفعلة لهذه المنشأة");
  if (!["reporting", "clearance"].includes(mode)) throw new Error("نوع التجربة غير صالح");
  const binary = env.ZATCA_SANDBOX_SDK_BIN;
  const sample = mode === "reporting" ? env.ZATCA_SANDBOX_SIMPLIFIED_XML : env.ZATCA_SANDBOX_STANDARD_XML;
  if (!binary || !isAbsolute(binary) || (sample && !isAbsolute(sample)) ||
      !env.ZATCA_SANDBOX_TOKEN || !env.ZATCA_SANDBOX_SECRET) {
    throw new Error("أكمل إعداد أداة الهيئة وبيانات الاعتماد التجريبية على الخادم");
  }
  const dir = await mkdtemp(join(tmpdir(), "hrb-zatca-"));
  try {
    const xml = sample ? await readFile(sample, "utf8") : makeSandboxInvoice(mode, env.ZATCA_SANDBOX_SELLER_VAT);
    const invoiceType = mode === "reporting" ? "02" : "01";
    if (!xml.match(/<cbc:InvoiceTypeCode\s+[^>]*name=["']([^"']+)["']/)?.[1].startsWith(invoiceType)) {
      throw new Error("نوع ملف العينة لا يطابق مسار الإرسال");
    }
    const source = join(dir, "sample.xml");
    await writeFile(source, xml, { mode: 0o600 });
    const requestPath = join(dir, "request.json");
    let prepared = source;
    const invoke = async args => {
      try {
        await run(binary, args, { cwd: dir, env, timeout: 45000, maxBuffer: 1024 * 1024 });
      } catch {
        throw new Error("تعذر تجهيز العينة بأداة الهيئة. تحقق من إعداد الشهادة التجريبية وأداة التوقيع");
      }
    };
    if (mode === "reporting") {
      prepared = join(dir, "signed.xml");
      await invoke(["-sign", "-qr", "-invoice", source, "-signedInvoice", prepared]);
    }
    await invoke(["-invoice", prepared, "-invoiceRequest", "-apiRequest", requestPath]);
    const request = JSON.parse(await readFile(requestPath, "utf8"));
    const receipt = await transmit(mode, request, {
      token: env.ZATCA_SANDBOX_TOKEN, secret: env.ZATCA_SANDBOX_SECRET
    });
    const validation = receipt.result?.validationResults;
    const codes = entries => Array.isArray(entries)
      ? entries.map(entry => entry?.code).filter(code => typeof code === "string").slice(0, 20) : [];
    return { accepted: receipt.accepted, httpStatus: receipt.httpStatus, uuid: request.uuid,
      warnings: codes(validation?.warningMessages), errors: codes(validation?.errorMessages) };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
