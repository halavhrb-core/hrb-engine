import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const policy = "config/source-governance.json";
const registry = "config/source-bound-agents.json";
const receipt = "hrb-source-hashes.json";
const sha = data => createHash("sha256").update(data).digest("hex");

function read(root, path) {
  assert(/^(shared\/office-services\.mjs|AGENTS\.md|(?:config|client\/src|server|docs)\/[a-zA-Z0-9_./-]+\.(?:tsx?|css|md|json|yaml))$/.test(path), "unapproved source path");
  assert(!path.split("/").some(part => !part || part.startsWith(".")), "unsafe path");
  const name = join(root, path);
  assert.equal(realpathSync(name), name, "linked source");
  assert(lstatSync(name).isFile(), "expected regular file");
  const data = readFileSync(name);
  assert(data.length > 0, "empty source");
  return data;
}

function inventory(root) {
  const rules = JSON.parse(read(root, policy));
  const catalog = JSON.parse(read(root, registry));
  for (const k of [rules, catalog]) {
    assert.equal(k.policy, "HRB_SOURCE_BOUND_V1");
    assert.equal(k.external_web, "DENY");
    assert.equal(k.external_knowledge, "DENY");
  }
  assert.equal(rules.default_decision, "DENY");
  assert.equal(rules.answer_without_verified_sources, "DENY");
  const agents = catalog.agents.filter(a => a.enabled && a.private_owner_only);
  assert.equal(agents.length, 31);
  assert.equal(new Set(agents.map(a => a.id)).size, 31);
  assert.equal(catalog.agents.length, 31);
  for (const [zone, count] of Object.entries({ sovereign: 22, control: 6, showcase: 3 })) {
    assert.equal(agents.filter(a => a.zone === zone).length, count);
  }
  const refs = rules.canonical_sources;
  const paths = refs.map(x => x.path);
  assert.equal(paths.length, 35);
  assert.equal(new Set(paths).size, 35);
  assert.equal(new Set(refs.map(x => x.id)).size, 35);
  assert(paths.includes(registry) && !paths.includes(policy));
  const missingTags = agents.filter(a => !a.tenant_only && !refs.some(x =>
    x.tags.some(t => a.source_tags.includes(t)))).map(a => a.id);
  return { paths: [policy, ...paths].sort(), sources: paths.length, agents: agents.length, missingTags,
    tenantOnly: agents.filter(a => a.tenant_only).map(a => a.id) };
}

export function verify(directory) {
  const root = realpathSync(directory);
  const { paths, ...summary } = inventory(root);
  const encoded = readFileSync(join(root, receipt));
  const actual = Object.fromEntries(paths.map(p => [p, sha(read(root, p))]));
  assert.deepEqual(actual, JSON.parse(encoded), "source receipt mismatch");
  return { ...summary, receiptSha256: sha(encoded) };
}

export function pack(directory) {
  const root = realpathSync(directory);
  const { paths } = inventory(root);
  const dist = join(root, "dist");
  mkdirSync(dist, { recursive: true });
  assert.equal(realpathSync(dist), dist);
  const stage = mkdtempSync(join(dist, ".hrb-stage-"));
  const target = join(dist, "hrb-private");
  try {
    const hashes = {};
    for (const path of paths) {
      const bytes = read(root, path);
      const dest = join(stage, path);
      mkdirSync(dirname(dest), { recursive: true, mode: 0o755 });
      writeFileSync(dest, bytes, { flag: "wx", mode: 0o444 });
      hashes[path] = sha(bytes);
    }
    writeFileSync(join(stage, receipt), JSON.stringify(hashes, null, 2) + "\n", { mode: 0o444 });
    const result = verify(stage);
    chmodSync(stage, 0o755);
    if (existsSync(target)) {
      assert.equal(realpathSync(target), target);
      assert(lstatSync(join(target, receipt)).isFile(), "unmanaged output");
      rmSync(target, { recursive: true });
    }
    renameSync(stage, target);
    return result;
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(process.argv[2] === "--verify" ? verify(process.cwd()) : pack(process.cwd())));
}
