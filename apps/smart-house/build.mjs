import { requireScope, seal } from "../../deploy/platforms/seal.mjs";
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { strict as assert } from "node:assert";

const appScope = requireScope("house");
const root = fileURLToPath(new URL(".", import.meta.url));
const output = join(root, "dist");
const files = ["index.html", "styles.css", "app.js"];
// Extract only the literal source kinds. Never import the server, tenant, or credential code.
const contract = await readFile(join(root, "../../server/smartEdge/contracts.ts"), "utf8");
const declaration = contract.match(/^export const SMART_EDGE_SOURCE_KINDS\s*=\s*(\[[^\]]*\])\s+as const;/m);
assert.ok(declaration, "Smart Edge source kinds not found");
const kinds = JSON.parse(declaration[1].replace(/,\s*\]$/, "]"));
const homeKinds = ["CAMERA_ONVIF", "CAMERA_RTSP", "NVR_EXPORT"].filter(kind => kinds.includes(kind));
assert.ok(homeKinds.length, "No supported home source kinds");
const script = await readFile(join(root, "app.js"), "utf8");
const marker = "/* SMART_EDGE_SOURCE_KINDS */ []";
assert.equal(script.split(marker).length, 2, "Missing or ambiguous Smart Edge injection point");
const page = await readFile(join(root, "index.html"), "utf8");
const owner = "إحدى منصات HRB Business Smart House";
assert.equal(page.split(owner).length, 2);
assert.ok(page.match(/<footer\b[^>]*>[\s\S]*?<\/footer>/i)?.[0].includes(owner));
assert.doesNotMatch(page, /(?:href|src)\s*=\s*["'](?:https?:|\/|\.\.\/)/i);
await mkdir(output, {recursive:true});
// Never publish stale or unrelated files, even after a local development build.
assert.ok((await readdir(output)).every(file => files.includes(file)), "Unexpected file in app output");
for (const file of files) {
  if (file === "app.js") await writeFile(join(output, file), script.replace(marker, JSON.stringify(homeKinds)));
  else await copyFile(join(root, file), join(output, file));
}

await seal(output, appScope);
