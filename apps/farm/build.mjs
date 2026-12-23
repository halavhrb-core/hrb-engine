import { requireScope, seal } from "../../deploy/platforms/seal.mjs";
import assert from "node:assert/strict";
import { copyFile, mkdir, readFile, readdir, lstat } from "node:fs/promises";
import { join } from "node:path";

const appScope = requireScope("farm");
const root = import.meta.dirname;
const out = join(root,"dist");
const assets = ["index.html","app.js","styles.css"];
const manifest = JSON.parse(await readFile(join(root,"../../platforms/farm/platform.json"),"utf8"));
assert.equal(manifest.platform_key,"farm");
assert.equal(manifest.tenant_seed_policy,"structure_only");
for (const entity of ["farms","fields","crop_cycles","harvests"]) assert(manifest.entities.includes(entity));
for (const type of ["soil_sensor","irrigation"]) assert(manifest.optional_connectors.includes(type));
assert(manifest.regulated_features.includes("automated_irrigation_control"));
const page = await readFile(join(root,"index.html"),"utf8");
assert(page.includes("<title>حَصاد | HRB Farms</title>"));
assert(page.includes("<footer>إحدى منصات HRB Business Smart House</footer>"));
assert.deepEqual([...page.matchAll(/\b(?:href|src)="([^"]*)"/g)].map(m=>m[1]), ["./styles.css","./app.js"]);
await mkdir(out,{recursive:true});
assert((await lstat(out)).isDirectory());
assert((await readdir(out,{withFileTypes:true})).every(f=>assets.includes(f.name)&&f.isFile()),
  "Unexpected file in farm output");
for (const asset of assets) {
  const path = join(root,asset);
  assert((await lstat(path)).isFile());
  await copyFile(path,join(out,asset));
}

await seal(out, appScope);
