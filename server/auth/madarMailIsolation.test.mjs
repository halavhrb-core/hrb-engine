import test from "node:test";
import assert from "node:assert/strict";
import { emailReadiness, canIssueMail, deliverMail } from "./mailDelivery.ts";

const base = {
  HRB_APP_SCOPE: "business", VITE_HRB_APP_SCOPE: "business",
  NODE_ENV: "production", K_SERVICE: "hrb-engine",
  RESEND_FROM: "no-reply@madar.hrb.it.com", RESEND_API_KEY: "fixture",
  HRB_MADAR_MAIL_MODE: "enabled"
};
const smtp = { SMTP_HOST: "localhost", SMTP_USER: "dev@example.invalid", SMTP_PASS: "fixture" };
const original = process.env;
const fetchOriginal = globalThis.fetch;
const target = "user@example.invalid";
let calls = 0;
globalThis.fetch = () => { calls++; throw new Error("Network disabled"); };
test.after(() => { process.env = original; globalThis.fetch = fetchOriginal; });

for (const [name, overrides] of Object.entries({
  held: {HRB_MADAR_MAIL_MODE:"hold"},
  noOptIn: {HRB_MADAR_MAIL_MODE:undefined},
  invalidMode: {HRB_MADAR_MAIL_MODE:"true"},
  emptyScope: {HRB_APP_SCOPE:""},
  unscoped: {HRB_APP_SCOPE:undefined},
  unscopedTest: {HRB_APP_SCOPE:undefined,NODE_ENV:"test",K_SERVICE:undefined,...smtp},
  wrongScope: {HRB_APP_SCOPE:"office"},
  wrongBuild: {VITE_HRB_APP_SCOPE:"office"},
  wrongService: {K_SERVICE:"hrb-office"},
  otherSender: {RESEND_FROM:"user@example.invalid"},
  otherAddress: {RESEND_FROM:"other@madar.hrb.it.com"},
  missingKey: {RESEND_API_KEY:""},
  heldWithSmtp: {...smtp,HRB_MADAR_MAIL_MODE:"hold"},
  copiedSmtp: {...smtp,HRB_APP_SCOPE:"office"},
})) {
  test(name, async () => {
    process.env = {...base, ...overrides};
    assert.equal(emailReadiness().provider, null);
    assert.equal(canIssueMail(target), false);
    for (const owner of [false,true]) {
      assert.equal(await deliverMail(target,{subject:"fixture",text:"fixture"},"fixture",owner),false);
    }
    assert.equal(calls,0);
  });
}
test("only explicit activation of Madar can report readiness", () => {
  process.env = {...base};
  assert.equal(emailReadiness().provider, "resend");
  assert.equal(canIssueMail(target),true);
  assert.equal(calls,0);
});
