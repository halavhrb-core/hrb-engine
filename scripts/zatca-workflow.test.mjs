import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, rm, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sandboxAvailable, runSandboxSample } from "../server/integrations/zatcaSandboxWorkflow.mjs";

const settings = { NODE_ENV: "test", ZATCA_SANDBOX_ENABLED: "true", ZATCA_SANDBOX_TENANT_ID: "4",
  ZATCA_SANDBOX_TOKEN: "test", ZATCA_SANDBOX_SECRET: "test", ZATCA_SANDBOX_SDK_BIN: "/test/sdk" };
test("production and other tenants cannot run samples", () => {
  assert.equal(sandboxAvailable(4, {...settings, NODE_ENV:"production"}), false);
  assert.equal(sandboxAvailable(3, settings), false);
  assert.equal(sandboxAvailable(undefined, settings), false);
});
for (const mode of ["reporting", "clearance"]) {
  test(mode + " SDK preparation, receipt redaction and cleanup", async () => {
    const dir = await mkdtemp(join(tmpdir(), "fixture-"));
    try {
      const file = join(dir, "template.xml");
      await writeFile(file, '<cbc:InvoiceTypeCode name="' + (mode === "reporting" ? "02" : "01") + '00000">388</cbc:InvoiceTypeCode>');
      const env = {...settings, ZATCA_SANDBOX_SIMPLIFIED_XML:file, ZATCA_SANDBOX_STANDARD_XML:file};
      const calls = [];
      let work;
      const run = async (_, args, opts) => {
        calls.push(args); work = opts.cwd;
        if (args.includes("-sign")) await writeFile(args.at(-1),"signed-sample");
        else {
          if (mode === "reporting") assert.equal(await readFile(args[1],"utf8"),"signed-sample");
          await writeFile(args.at(-1),JSON.stringify({uuid:"local-test"}));
        }
      };
      const receipt = await runSandboxSample(mode,4,env,run,async () => ({
        accepted:true,httpStatus:202,result:{validationResults:{warningMessages:[{code:"W1"}]},secret:"hidden"}
      }));
      assert.deepEqual(receipt,{accepted:true,httpStatus:202,uuid:"local-test",warnings:["W1"],errors:[]});
      assert.equal(calls.length,mode === "reporting" ? 2 : 1);
      await assert.rejects(access(work));
    } finally { await rm(dir,{recursive:true,force:true}); }
  });
}
test("generated samples balance and do not reuse UUIDs", async () => {
  const { makeSandboxInvoice } = await import("../server/integrations/zatcaSandboxInvoice.mjs");
  const reporting = makeSandboxInvoice("reporting","399999999900003");
  const clearance = makeSandboxInvoice("clearance","399999999900003");
  assert.match(reporting,/0200000/);
  assert.match(clearance,/0100000/);
  assert.match(clearance,/11\.50/);
  assert.notEqual(reporting.match(/<cbc:UUID>([^<]+)/)[1],clearance.match(/<cbc:UUID>([^<]+)/)[1]);
  assert.throws(() => makeSandboxInvoice("clearance","invalid"));
});
