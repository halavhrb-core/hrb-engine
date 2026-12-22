import { requireScope, seal } from "../../deploy/platforms/seal.mjs";
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { strict as assert } from "node:assert";

const appScope = requireScope("sawti");
const root = fileURLToPath(new URL(".", import.meta.url));
const local = process.argv[2] === "--local";
const output = join(root, local ? "dist-local" : "dist");
const files = ["index.html", "styles.css", "app.js", "isolate-wav.py"];
let page = await readFile(join(root, "index.html"), "utf8");
let launcher = await readFile(join(root, "isolate-wav.py"), "utf8");
const owner = "إحدى منصات HRB Business Smart House";
assert.equal(page.split(owner).length, 2);
assert.ok(page.match(/<footer\b[^>]*>[\s\S]*?<\/footer>/i)?.[0].includes(owner));
assert.doesNotMatch(page, /(?:href|src)\s*=\s*["'](?:https?:|\/|\.\.\/)/i);
assert.match(page, /href="\.\/isolate-wav\.py"/);
assert.doesNotMatch(launcher, /def isolate\(/);
if (local) {
  // Only the operator's offline build can include the private engine.
  assert.ok(process.env.HRB_AUDIO_ISOLATE, "Set HRB_AUDIO_ISOLATE to the approved isolate.py");
  const engine = (await readFile(process.env.HRB_AUDIO_ISOLATE, "utf8")).replaceAll("\r\n", "\n");
  const pin = launcher.match(/ENGINE_SHA256 = "([a-f0-9]{64})"/)?.[1];
  assert.equal(createHash("sha256").update(engine).digest("hex"), pin, "Unexpected isolate.py");
  launcher = launcher.replace("# SAWTI_LOCAL_ENGINE", () => engine);
  page = page.replace("هذا الخيار لمن لديهم نسخة معتمدة من محرك <bdi>isolate.py</bdi>.", "تحتوي الأداة على المحرك المعتمد.")
             .replace(" وملف <bdi>isolate.py</bdi> المعتمد", "");
}
await mkdir(output, {recursive:true});
// Never publish stale or unrelated files, even after a local development build.
assert.ok((await readdir(output)).every(file => files.includes(file)), "Unexpected file in app output");
for (const file of ["styles.css", "app.js"]) await copyFile(join(root, file), join(output, file));
await writeFile(join(output, "index.html"), page);
await writeFile(join(output, "isolate-wav.py"), launcher);

await seal(output, appScope, local);
