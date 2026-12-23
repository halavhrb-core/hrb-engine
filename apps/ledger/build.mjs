import { requireScope, seal } from "../../deploy/platforms/seal.mjs";
import { copyFile, mkdir, readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { strict as assert } from "node:assert";

const appScope = requireScope("ledger");
const root = fileURLToPath(new URL(".", import.meta.url));
const output = join(root, "dist");
const files = ["index.html", "styles.css", "app.js"];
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
