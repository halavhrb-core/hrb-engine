import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const apiPath = pathToFileURL(resolve("server/_core/sourceBoundAgents.ts"));
process.chdir(process.argv[2] || "dist/hrb-private");
const api = await import(apiPath);
const refs = JSON.parse(readFileSync("config/source-governance.json")).canonical_sources;
const agents = api.listPrivateSourceBoundAgents();
const result = { registry: agents.length, answered: [], skipped: [], deniedCredentialRequests: 0 };
for (const a of agents) {
  const src = refs.find(s => s.tags.some(t => a.source_tags.includes(t)));
  const query = src ? readFileSync(src.path, "utf8").match(/[a-zA-Z\u0621-\u064a]{5,}/u)?.[0] : "الخدمات";
  const response = api.answerFromPrivateSources(query, a.id);
  if (a.tenant_only || !src) {
    assert.equal(response.status, "REFUSED_NO_VERIFIED_SOURCE");
    result.skipped.push(a.id);
  } else {
    assert.equal(response.status, "ANSWERABLE", a.id);
    assert(response.evidence.length > 0);
    for (const item of response.evidence) {
      assert.equal(item.sha256, createHash("sha256").update(readFileSync(item.source_path)).digest("hex"));
      assert(item.gates.length === 5 && item.gates.every(g=>g.status==="PASS"));
    }
    result.answered.push(a.id);
  }
  assert.equal(api.answerFromPrivateSources("password", a.id).evidence.length, 0);
  result.deniedCredentialRequests++;
}
assert.equal(agents.length, 31);
assert(result.answered.length >= 27, "source coverage regressed");
console.log(JSON.stringify(result));
