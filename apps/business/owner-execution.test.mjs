import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const source = readFileSync(new URL("../../client/src/components/OwnerExecutionWorkspace.tsx", import.meta.url), "utf8");
const logic = source.slice(source.indexOf("const labels:"), source.indexOf("function Status("));
const { labels, providerDetail, requestError } = await import("data:text/javascript," + encodeURIComponent(stripTypeScriptTypes(logic) + "\nexport {labels, providerDetail, requestError};"));

test("execution explains configuration without claiming a live or verified connection", () => {
  assert.match(providerDetail("n8n", "AUTH_REQUIRED"), /عنوان استقبال/);
  assert.match(providerDetail("n8n", "READ_ONLY"), /رمز الربط/);
  assert.match(providerDetail("HRB705", "AUTH_REQUIRED"), /لا يدل ذلك على توقف الموقع/);
  assert.match(providerDetail("OpenAI", "CONNECTED"), /لم يُختبر/);
  assert.match(labels.EXECUTION_READY, /الإعدادات/);
  assert.match(labels.SUCCEEDED, /القناة/);
  assert.doesNotMatch(source, /\{item\.detail\}|\{\w+\.error\.message\}|\{receipt\.error_code\}/);
  assert.match(requestError("لا توجد مؤسسة مفعلة"), /منشأة/);
  assert.doesNotMatch(requestError("untrusted remote failure"), /untrusted/);
});

test("questions remain separate from tasks, and saving never dispatches", () => {
  assert.doesNotMatch(source, /prefillTask|setTask\(value/);
  assert.match(source, /href="#elias-owner-chat"/);
  const handler = source.slice(source.indexOf("const submitBoundRequest"), source.indexOf("<section"));
  assert.match(handler, /submit\.mutate/);
  assert.doesNotMatch(handler, /dispatch\.mutate|approve\.mutate|retry\.mutate|\.slice\(/);
  assert.match(source, /taskLimit = 2000 - prefix.length/);
  assert.equal(source.match(/disabled=\{pending \|\| !executionChannelReady\}/g)?.length, 3);
  assert.match(source, /!capabilities.isError.*!capabilities.isFetching/);
  assert.match(source, /n8nCapability\?\.status === "EXECUTION_READY"/);
});
