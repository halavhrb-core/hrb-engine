// Dated characterization checks for T-003. Run only against the pinned sources.
// No app startup, network, credentials, database, or production writes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";

const root = new URL("../../../../", import.meta.url);
const snapshot = JSON.parse(readFileSync(new URL("./sources.json", import.meta.url)));
const files = {};
for (const [path, expected] of Object.entries(snapshot.blobs)) {
  const bytes = readFileSync(new URL(path, root));
  const actual = createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex");
  assert.equal(actual, expected, "Snapshot changed. Read " + path + " at " + snapshot.base);
  files[path] = bytes.toString("utf8");
}
const router = files["server/routers/agriculture.ts"];
const ui = files["client/src/pages/locations/Farms.tsx"];
const ddl = files["drizzle/0033_manufacturing_agriculture_intake_foundation.sql"];
function lines(path, first, last) {
  return files[path].split("\n").slice(first - 1, last).join("\n");
}
test("source: 23 Git blobs match the dated evidence set", () => {
  assert.equal(Object.keys(files).length, 23);
});
test("source: farms screen and all four procedures agree on query vs mutation", () => {
  assert.match(files["client/src/App.tsx"], /path="sectors\/agriculture" element=\{<Farms/);
  assert.match(files["server/routers.ts"], /agriculture:\s*agricultureRouter/);
  const declared = [...router.matchAll(/^\s*(\w+): agricultureProcedure\.(query|input)/gm)]
    .map(([, name, op]) => name + (op === "query" ? ":Query" : ":Mutation"));
  const calls = [...ui.matchAll(/trpc\.agriculture\.(\w+)\.use(Query|Mutation)\(/g)]
    .map(([, name, op]) => name + ":" + op);
  assert.deepEqual(calls.sort(), declared.sort());
  assert.equal(new Set(calls).size, 4);
});
test("source: admission chain and tenant predicates present, no live isolation claim", () => {
  assert.match(router, /admittedEnterpriseProcedure\("agriculture", "agriculture"\)/);
  assert.match(lines("server/_core/trpc.ts",265,285), /requireUser[\s\S]*requireTenant[\s\S]*requireLegalAdmission[\s\S]*assertEnterpriseAccess/);
  assert.match(router, /c\.tenant_id=f\.tenant_id AND c\.field_id=f\.id/);
  assert.match(router, /f\.tenant_id=c\.tenant_id AND f\.id=c\.field_id/);
  assert.equal((router.match(/WHERE [fc]\.tenant_id=\$\{ctx\.tenantId\}/g) || []).length, 3);
  for (const key of ["field_code","cycle_code"]) {
    assert.ok(ddl.includes("UNIQUE (tenant_id, " + key + ")"));
  }
});
test("source: PIVOT is an irrigation enum in UI, router and migration", () => {
  for (const text of [ui, router, ddl]) assert.match(text, /PIVOT/);
  assert.deepEqual(JSON.parse(files["platforms/farm/platform.json"]).status, "draft");
  assert.match(files["server/ingestion/contracts/index.ts"], /AGRICULTURE: \[farmFieldContract, cropCycleContract\]/);
});

// Only the identified function bodies from the pinned sources are executed.
// SQL fragments are captured as text and values. The executor supplies fixture
// rows, so this cannot assess DB constraints, RLS, middleware or the full pipeline.
const types = lines("server/ingestion/contracts/types.ts", 46, 62).replaceAll("export function", "function");
const insert = lines("server/routers/ingestionCore.ts", 131, 530);
const compile = (src, env) => runInNewContext(stripTypeScriptTypes(src), env, {timeout: 1500});
const writer = compile(types + "\n" + insert + "\ninsertCanonicalRecord", {
  sql: (parts,...values) => ({text:parts.join("?"), values}),
  TRPCError: class extends Error {constructor(options) {super(options.message); this.code=options.code;}},
});
function fixture(table, data, answers = []) {
  const calls = [];
  const db = { execute: async q => {
    calls.push(q);
    assert.ok(answers.length, "unexpected SQL call");
    return {rows: answers.shift()};
  }};
  const work = writer(db, "fixture-A", {canonicalWrite:{table,targetEntityType:table}},
    {normalized_payload:data});
  return {calls, work};
}
const field = {fieldCode:" plot-a ",name:"Demo",irrigationType:"pivot",areaHectares:1.25};
const cycle = {fieldCode:"plot-a",cycleCode:"s-1",cropType:"Demo",cultivationMode:"seasonal"};
test("boundary: importer rejects negative area and unknown irrigation before SQL", async () => {
  for (const [patch, expected] of [[{areaHectares:-1},/INVALID_areaHectares/],
                                  [{irrigationType:"unknown"},/INVALID_irrigationType/]]) {
    const {calls,work} = fixture("farm_fields", {...field,...patch});
    await assert.rejects(work, expected);
    assert.equal(calls.length,0);
  }
});
test("finding: importer uppercases codes while direct create binds the supplied code", async () => {
  const {calls,work} = fixture("farm_fields",field,[[{id:11}]]);
  assert.equal((await work).created,true);
  assert.deepEqual(calls[0].values, ["fixture-A","PLOT-A","Demo",null,1.25,"PIVOT"]);
  assert.match(ui,/code: fieldCode\.trim\(\),/);
  assert.match(router, /VALUES\(\$\{ctx\.tenantId\},\$\{input\.code\},\$\{input\.name\}/);
});
test("boundary: an import conflict uses the existing tenant and code", async () => {
  const {calls,work} = fixture("farm_fields",field,[[],[{id:41}]]);
  const reply = await work;
  assert.equal(reply.created,false);
  assert.equal(reply.targetId,41);
  assert.deepEqual(calls[1].values, ["fixture-A","PLOT-A"]);
});
test("boundary: missing field reference stops cycle insertion", async () => {
  const {calls,work} = fixture("crop_cycles",cycle,[[]]);
  await assert.rejects(work,/FARM_FIELD_REFERENCE_NOT_FOUND/);
  assert.equal(calls.length,1);
  assert.deepEqual(calls[0].values,["fixture-A","PLOT-A"]);
});
test("finding: import field lookup omits the direct writer's active check", async () => {
  const {calls,work} = fixture("crop_cycles",cycle,[[{id:2}],[{id:5}]]);
  await work;
  assert.match(calls[0].text,/WHERE tenant_id = \? AND field_code = \?/);
  assert.doesNotMatch(calls[0].text,/is_active/i);
  assert.match(router,/f\.id=\$\{input\.fieldId\} AND f\.is_active=true/);
});
test("finding: reversed dates reach the SQL boundary of the isolated importer", async () => {
  const {calls,work} = fixture("crop_cycles",{...cycle,plantedAt:"2026-06-10",
    expectedHarvestAt:"2026-06-09"},[[{id:2}],[{id:5}]]);
  await work;
  assert.match(calls[1].text,/INSERT INTO crop_cycles/);
  assert.deepEqual(calls[1].values.slice(-2),["2026-06-10","2026-06-09"]);
});
test("boundary: observation metrics distinguish relative humidity from soil probes", () => {
  const allowed = lines("server/routers/evidenceOperations.ts",10,10);
  assert.deepEqual([...allowed.matchAll(/'([^']+)'/g)].map(m=>m[1]),["temp_c","rh_pct","co2_ppm","weight_kg"]);
  assert.match(files["server/evidence/service.ts"],/AUTHENTICATED_USER_OBSERVATION/);
});
test("finding: unavailable edge status stops runOnce before collecting new records", async () => {
  let collected = 0;
  const run = compile(lines("server/smartEdge/agent.ts",717,770) + "\nrunOnce", {
    edgeFetch:async () => ({response:{ok:false,status:503},body:{}}),
    collect:async () => {collected++;}, flush:async () => {}
  });
  await assert.rejects(run({edgeId:"fixture"}, {}, null, ""), /EDGE_STATUS_UNAVAILABLE:503/);
  assert.equal(collected,0);
});
