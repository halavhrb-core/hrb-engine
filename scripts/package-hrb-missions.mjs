// Supplement private mission audits only. These files grant no knowledge tags.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join } from "node:path";
import { verify } from "./package-hrb-sources.mjs";

const auditOnly = [
  "client/src/pages/LoginPage.tsx",
  "client/src/pages/accounting/AccountingDashboard.tsx",
  "client/src/pages/locations/Factories.tsx",
  "server/routers/businessOnboarding.ts",
  "server/routers/modules.ts",
  "server/routers/accounting.ts",
  "server/routers/chartOfAccounts.ts",
  "server/routers/integrations.ts",
  "server/routers/msOAuth.ts",
  "server/routers/retailConnectorContracts.ts",
  "server/routers/manufacturing.ts",
  "server/routers/decisionPulse.ts",
  "server/routers/aiBusinessServices.ts",
  "server/services/developmentServices.ts",
  "scripts/build-smart-edge.mjs",
];

// Node 24 needs an explicit extension for this single bundler-style import.
const missions = new URL("../server/_core/agentMissions.ts", import.meta.url);
const hook = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL === missions.href && specifier === "./sourceBoundAgents") specifier += ".ts";
    return next(specifier, context);
  },
});
const { AGENT_MISSIONS, runMissionSourceAudit } = await import(missions.href);
hook.deregister();

const root = realpathSync(".");
const out = join(root, "dist/hrb-private");
assert.equal(realpathSync(out), out);
const receipt = verify(out);
const governed = JSON.parse(readFileSync(join(out, "hrb-source-hashes.json"), "utf8"));
const required = new Set(AGENT_MISSIONS.flatMap(m => m.sourcePaths).filter(p => !Object.hasOwn(governed, p)));
assert.deepEqual(required, new Set(auditOnly), "review private mission allowlist");
for (const file of auditOnly) {
  const src = join(root, file);
  const dest = join(out, file);
  assert.equal(realpathSync(src), src, "linked mission source");
  mkdirSync(dirname(dest), { recursive: true, mode: 0o755 });
  assert.equal(realpathSync(dirname(dest)), dirname(dest), "linked mission destination");
  writeFileSync(dest, readFileSync(src), { flag: "wx", mode: 0o444 });
}

const ids = new Set(AGENT_MISSIONS.map(m => m.id));
assert.equal(ids.size, 17);
const expected = new Map([...ids].map(id => [id, runMissionSourceAudit(id).evidence]));
process.chdir(out);
for (const id of ids) {
  const audit = runMissionSourceAudit(id);
  assert.equal(audit.status, "SOURCE_AUDITED", id);
  assert.deepEqual(audit.evidence, expected.get(id), id);
}
assert.deepEqual(verify(out), receipt);
console.log(JSON.stringify({ auditedMissions: ids.size, auditOnlyFiles: auditOnly.length }));
