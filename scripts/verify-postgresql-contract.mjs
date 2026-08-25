import { readFileSync, readdirSync, statSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const RULES = [
  { id: "MYSQL_DRIVER", pattern: /(?:from\s+["']mysql2(?:\/promise)?["']|require\(["']mysql2(?:\/promise)?["']\)|["']mysql2["']\s*:)/g },
  { id: "DRIZZLE_MYSQL", pattern: /drizzle-orm\/mysql(?:2|-core)/g },
  { id: "MYSQL_SCHEMA", pattern: /\bmysql(?:Table|Enum|Schema|View)\b/g },
  { id: "MYSQL_DIALECT", pattern: /dialect\s*:\s*["']mysql["']/g },
  { id: "MYSQL_URL", pattern: /mysql:\/\//g },
];

const SOURCE_ROOTS = ["client", "server", "shared", "drizzle", "scripts", ".github/workflows"];
const ROOT_FILES = ["package.json", "drizzle.config.ts"];
const EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json", ".yml", ".yaml"]);
const IGNORED_DIRS = new Set(["node_modules", "dist", "coverage", ".git", "artifacts"]);

function walk(path) {
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path).flatMap((entry) => {
    if (IGNORED_DIRS.has(entry)) return [];
    return walk(join(path, entry));
  });
}

export function inspectContent(content, file) {
  return RULES.flatMap(({ id, pattern }) => {
    pattern.lastIndex = 0;
    return [...content.matchAll(pattern)].map((match) => ({
      rule: id,
      file,
      line: content.slice(0, match.index).split("\n").length,
      match: match[0],
    }));
  });
}

export function inspectRepository(root) {
  const candidates = [
    ...ROOT_FILES.map((file) => join(root, file)),
    ...SOURCE_ROOTS.flatMap((dir) => {
      const path = join(root, dir);
      try { return walk(path); } catch { return []; }
    }),
  ];

  return candidates
    .filter((file) => EXTENSIONS.has(extname(file)))
    .filter((file) => !/\.test\.[cm]?[jt]sx?$/.test(file))
    .flatMap((file) => inspectContent(readFileSync(file, "utf8"), relative(root, file)));
}

export function run(root = process.cwd(), reportPath = "artifacts/postgresql-contract.json") {
  const violations = inspectRepository(resolve(root));
  const report = {
    generated_at: new Date().toISOString(),
    database: "postgresql",
    status: violations.length === 0 ? "PASS" : "FAIL",
    violation_count: violations.length,
    violations,
  };
  const output = resolve(root, reportPath);
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`PostgreSQL contract: ${report.status} (${violations.length} violation(s))`);
  for (const item of violations) console.error(`${item.file}:${item.line} [${item.rule}] ${item.match}`);
  return report;
}

if (resolve(process.argv[1] || "") === fileURLToPath(import.meta.url)) {
  const report = run();
  process.exitCode = report.status === "PASS" ? 0 : 1;
}
