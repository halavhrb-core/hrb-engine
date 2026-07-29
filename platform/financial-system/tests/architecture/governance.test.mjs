import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { extname, join, relative } from "node:path";
import test from "node:test";

const rootUrl = new URL("../../", import.meta.url);
const root = rootUrl.pathname;
const allowedText = new Set([
  ".example", ".gitignore", ".json", ".md", ".mjs", ".ts", ".yaml"
]);

async function files(dir) {
  const output = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (["node_modules", "dist"].includes(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) output.push(...await files(path));
    else output.push(path);
  }
  return output;
}

test("repository contains no seed or fixtures paths", async () => {
  const paths = (await files(root)).map((path) => relative(root, path).toLowerCase());
  assert.equal(paths.some((path) => /(^|[/._-])(seed|seeds|fixture|fixtures)([/._-]|$)/.test(path)), false);
});

test("external integrations are disabled in every environment template", async () => {
  const env = await readFile(join(root, ".env.example"), "utf8");
  assert.match(env, /^EXTERNAL_INTEGRATIONS_ENABLED=false$/m);
  const compose = await readFile(join(root, "infrastructure/deployment/compose.yaml"), "utf8");
  assert.equal((compose.match(/EXTERNAL_INTEGRATIONS_ENABLED: "false"/g) ?? []).length, 2);
});

test("tracked foundation files contain no live URLs or embedded secrets", async () => {
  const candidates = (await files(root)).filter((path) => allowedText.has(extname(path)) || path.endsWith(".gitignore"));
  for (const path of candidates) {
    const text = await readFile(path, "utf8");
    assert.doesNotMatch(text, /https?:\/\/(?!registry\.npmjs\.org)/i, relative(root, path));
    assert.doesNotMatch(text, /(password|secret|token|api[_-]?key)\s*[:=]\s*["']?[^\s"']+/i, relative(root, path));
  }
});
