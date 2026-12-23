import test from "node:test";
import assert from "node:assert/strict";
import { submitSandbox } from "./zatca-sandbox.mjs";

const payload = { uuid: "d8ea0000-0000-4000-8000-000000000001",
  invoice: Buffer.from("<test/>").toString("base64"), invoiceHash: Buffer.alloc(32).toString("base64") };
const credentials = { token: "local-test", secret: "test" };
for (const mode of ["reporting", "clearance"]) {
  test(mode + " sandbox request and receipt", async () => {
    const receipt = await submitSandbox(mode, payload, credentials, async (url, init) => {
      assert.equal(url, "https://gw-fatoora.zatca.gov.sa/e-invoicing/developer-portal/invoices/" + mode + "/single");
      assert.deepEqual(JSON.parse(init.body), payload);
      assert.equal(init.redirect, "error");
      assert.equal(init.headers["Clearance-Status"], mode === "reporting" ? "0" : "1");
      return Response.json(mode === "reporting" ? { reportingStatus: "REPORTED" } :
        { clearanceStatus: "CLEARED", clearedInvoice: payload.invoice }, { status: 202 });
    });
    assert.equal(receipt.accepted, true);
  });
}
for (const [status, body] of [[400,{reportingStatus:"REPORTED"}],[200,{}],
  [200,{reportingStatus:"REPORTED",validationResults:{status:"ERROR"}}]]) {
  test("fail closed on HTTP " + status + " " + JSON.stringify(body), async () => {
    const receipt = await submitSandbox("reporting", payload, credentials, async () => Response.json(body,{status}));
    assert.equal(receipt.accepted,false);
  });
}
test("requires cleared invoice and valid credentials and envelope", async () => {
  assert.equal((await submitSandbox("clearance",payload,credentials,async () =>
    Response.json({clearanceStatus:"CLEARED"}))).accepted,false);
  const offline = () => assert.fail("unexpected HTTP request");
  await assert.rejects(submitSandbox("reporting", payload, {}, offline), /credentials/);
  await assert.rejects(submitSandbox("reporting", {...payload, invoiceHash:"abc"}, credentials, offline), /SDK/);
  await assert.rejects(submitSandbox("production", payload, credentials, offline), /mode/);
});
