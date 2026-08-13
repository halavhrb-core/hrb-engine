import { createHash } from "node:crypto";
import { cp, lstat, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { basename, join, relative, resolve, sep } from "node:path";

const root = resolve(import.meta.dirname, "..");
const outputRoot = join(root, "tmp", "release");
const stage = join(outputRoot, "hrb-financial-system");
const archive = join(outputRoot, "hrb-financial-system.tar.gz");
const sourceCommit = process.env.SOURCE_COMMIT;
const included = [
  ".dockerignore", ".env.example", ".gitignore", "README.md", "package.json", "package-lock.json",
  "tsconfig.json", "tsconfig.base.json", "apps", "packages", "modules",
  "infrastructure", "docs", "tests", "tools"
];
const excludedNames = new Set(["node_modules", "dist", ".npm-cache", "tmp", "coverage", "backups", "uploads"]);
const excludedFile = /(?:\.tsbuildinfo|\.log)$/i;
const secretFile = /(^|\/)(\.env(?:\..+)?|.*\.(?:pem|key|p12|pfx|jks|keystore))$/i;
const secretContent = /(?:-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|(?:api[_-]?key|client[_-]?secret|password|token)\s*[:=]\s*["']?[A-Za-z0-9_\-\/+=]{16,})/i;

if (!/^[a-f0-9]{40}$/i.test(sourceCommit ?? "")) {
  throw new Error("SOURCE_COMMIT must be the exact 40-character Git commit SHA");
}

await rm(outputRoot, { recursive: true, force: true });
await mkdir(stage, { recursive: true });

async function collect(path) {
  const info = await lstat(path);
  const rel = relative(root, path).split(sep).join("/");
  if (info.isSymbolicLink()) throw new Error(`Symlinks are not allowed in release: ${rel}`);
  if (info.isDirectory()) {
    if (excludedNames.has(basename(path))) return [];
    const entries = await readdir(path);
    const nested = await Promise.all(entries.sort().map((entry) => collect(join(path, entry))));
    return nested.flat();
  }
  if (excludedFile.test(rel)) return [];
  if (secretFile.test(rel) && rel !== ".env.example") throw new Error(`Secret-like file rejected: ${rel}`);
  const content = await readFile(path);
  if (secretContent.test(content.toString("utf8"))) throw new Error(`Secret-like content rejected: ${rel}`);
  return [{ path: rel, sha256: createHash("sha256").update(content).digest("hex"), bytes: content.length }];
}

const files = (await Promise.all(included.map((entry) => collect(join(root, entry))))).flat().sort((a, b) => a.path.localeCompare(b.path));
for (const entry of included) {
  await cp(join(root, entry), join(stage, entry), {
    recursive: true,
    filter: (source) => !excludedNames.has(basename(source)) && !excludedFile.test(source)
  });
}

const manifest = {
  schema: "hrb-financial-release/v1",
  sourceCommit: sourceCommit.toLowerCase(),
  externalIntegrationsEnabled: false,
  fileCount: files.length,
  files
};
await writeFile(join(stage, "release-manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);

const tar = spawnSync("tar", [
  "--sort=name", "--mtime=UTC 1970-01-01", "--owner=0", "--group=0", "--numeric-owner",
  "-czf", archive, "-C", outputRoot, "hrb-financial-system"
], { encoding: "utf8" });
if (tar.status !== 0) throw new Error(`tar failed: ${tar.stderr.trim()}`);

const archiveBytes = await readFile(archive);
const archiveSha256 = createHash("sha256").update(archiveBytes).digest("hex");
await writeFile(join(outputRoot, "SHA256SUMS"), `${archiveSha256}  hrb-financial-system.tar.gz\n`);
console.log(JSON.stringify({ archive: relative(root, archive), archiveSha256, fileCount: files.length }, null, 2));
