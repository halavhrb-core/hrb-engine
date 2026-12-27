import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { eliasOwnerLink } from "../../server/_core/eliasOwnerLink.ts";
const good = "https://demo-space.app.n8n.cloud/projects/TestProject/agents/TestAgent";
test("only an explicit, canonical n8n project agent URL can be returned", () => {
  assert.deepEqual(eliasOwnerLink(good), {eliasUrl:good});
  for (const value of [undefined, "", " ", "https://app.n8n.cloud", good+"?data=1", good+"#extra",
    good+"/",good+"/../other",good.replace("https:", "http:"),good.replace("https://","https://user@"),
    good.replace(".cloud/",".cloud.example/"), good.replace("agents","webhook"),
    good.replace("TestAgent","%2E"),good.replace("TestProject","x/y"),good.replace("TestAgent","a".repeat(65))]) {
    assert.deepEqual(eliasOwnerLink(value), {});
  }
});
test("an owner identity check precedes the private link and no n8n URL comes from client input",()=>{
  const src=readFileSync(new URL("../../server/_core/ownerN8nChatProxy.ts",import.meta.url),"utf8");
  const status=src.slice(src.indexOf('router.get("/status"'),src.indexOf('router.post("/"'));
  const gate=status.indexOf("if (!(await owner(req, res)))");
  assert.ok(gate!==-1 && status.indexOf("eliasOwnerLink(process.env.HRB_OWNER_ELIAS_URL)")>gate);
  assert.doesNotMatch(status,/req\.(?:query|body|params)/);
  assert.match(src,/isPlatformOwnerIdentity\(ctx.user\)/);
  assert.match(src,/res.setHeader\("cache-control", "no-store"\)/);
});
test("owner link is separate from the chat destination and safe to open",()=>{
  const ui=readFileSync(new URL("../../client/src/components/OwnerN8nChat.tsx",import.meta.url),"utf8");
  assert.match(ui,/href=\{configuration.eliasUrl\}/);
  assert.match(ui,/rel="noopener noreferrer"/);
  assert.match(ui,/referrerPolicy="no-referrer"/);
  assert.match(ui,/webhookUrl: "\/api\/owner\/chat"/);
  assert.doesNotMatch(ui,/https:\/\/[^/]+\.app\.n8n\.cloud/);
});
test("the link is validated before the build and passed only to the no-traffic candidate",()=>{
  const release=readFileSync(new URL("./release-doha.mjs",import.meta.url),"utf8");
  const validate=release.indexOf("eliasOwnerLink(process.env.HRB_OWNER_ELIAS_URL)");
  assert.ok(validate>0 && validate < release.indexOf("const before = describe()"));
  assert.match(release,/assert\(eliasUrl,/);
  assert.match(release,/const env=\{\.\.\.ownerEnv,HRB_RELEASE_COMMIT/);
  assert.match(release,/--no-traffic[\s\S]+--update-env-vars=/);
  assert.doesNotMatch(release,/VITE_\w*ELIAS/);
});
