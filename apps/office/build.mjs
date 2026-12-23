import { requireScope, seal } from "../../deploy/platforms/seal.mjs";
import { copyFile, mkdir, readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";

const appScope = requireScope("office");
const root = fileURLToPath(new URL(".", import.meta.url));
const output = join(root, "dist");
// halavhrb-core/hrb-office-services @ 7fa689cfc6680ee15378e39e63289982f41bd86b
// app/public/office-services.mjs, pinned to its SHA256SUMS entry.
const catalog = "office-services.mjs";
const digest = createHash("sha256").update(await readFile(join(root, catalog))).digest("hex");
assert.equal(digest, "f223f9e0af542ce0f325dc75362a2b24ed06b8c8cf69a14ada640def4accb1ac",
  "Office directory differs from the reviewed release");
const files = ["index.html", "styles.css", "app.js", catalog];
const page = await readFile(join(root, "index.html"), "utf8");
const owner = "إحدى منصات HRB Business Smart House";
assert.equal(page.split(owner).length, 2);
assert.ok(page.match(/<footer\b[^>]*>[\s\S]*?<\/footer>/i)?.[0].includes(owner));
assert.doesNotMatch(page, /(?:href|src)\s*=\s*["'](?:https?:|\/|\.\.\/)/i);
await mkdir(output, {recursive:true});
// Never publish stale or unrelated files, even after a local development build.
assert.ok((await readdir(output)).every(file => files.includes(file)), "Unexpected file in app output");
for (const file of files) await copyFile(join(root, file), join(output, file));

await seal(output, appScope);
