import fs from "node:fs";
import path from "node:path";

export type ObserverScope = "accounting" | "settings" | "microsoft" | "ai" | "voice" | "media" | "deployment" | "all";

const scopeTerms: Record<ObserverScope, string[]> = {
  accounting: ["accounting", "invoice", "journal", "ledger", "zakat", "tax", "expense", "financial"],
  settings: ["settings", "config", "integration", "provider", "audit"],
  microsoft: ["microsoft", "oauth", "azure", "oidc", "entra"],
  ai: ["ai", "assistant", "openai", "provider", "smartsearch", "search", "report"],
  voice: ["voice", "audio", "record", "speech", "transcrib"],
  media: ["image", "photo", "camera", "media", "upload", "storage", "s3"],
  deployment: ["github", "release", "deploy", "server", "hrb705", "sha", "health"],
  all: [],
};
const roots = ["client/src", "server", "drizzle", "docs/operations", "config"];
const allowed = new Set([".ts", ".tsx", ".js", ".mjs", ".json", ".md", ".yaml", ".yml"]);

function walk(root: string, current: string, files: string[]) {
  if (!fs.existsSync(current)) return;
  for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
    if (["node_modules", "dist", ".git", "artifacts"].includes(entry.name)) continue;
    const absolute = path.join(current, entry.name);
    if (entry.isDirectory()) walk(root, absolute, files);
    else if (allowed.has(path.extname(entry.name))) files.push(path.relative(root, absolute).replaceAll("\\", "/"));
  }
}

const testFilePattern = /\.(test|spec)\.[cm]?[jt]sx?$/;
const legacyDrizzleMetaPattern = /^drizzle\/meta\//;
const executableMysqlPatterns = [
  /(?:from\s+["']mysql2(?:\/promise)?["']|require\(["']mysql2(?:\/promise)?["']\))/,
  /drizzle-orm\/mysql(?:2|-core)/,
  /\bmysql(?:Table|Enum|Schema|View)\b/,
  /dialect\s*:\s*["']mysql["']/,
  /mysql:\/\//,
  /\bonDuplicateKeyUpdate\b/,
];

function hasExecutableMysql(file: string, source: string): boolean {
  if (testFilePattern.test(file)) return false;
  if (file.startsWith("docs/")) return false;
  if (legacyDrizzleMetaPattern.test(file)) return false;
  return executableMysqlPatterns.some(pattern => pattern.test(source));
}

function hasOperationalPlaceholder(file: string, source: string): boolean {
  if (testFilePattern.test(file)) return false;
  if (file === "server/services/platformObserver.ts") return false;
  return /(?:\b(?:TODO|FIXME|NOT_IMPLEMENTED)\b|In Development|قيد الربط النهائي|قيد التطوير|\bmock(?:Data|Response|Service|Provider|Result)\b|\bInDevelopment\b)/i.test(source);
}

function hasMisleadingConnectionSuccess(file: string, source: string): boolean {
  if (testFilePattern.test(file) || file === "server/services/platformObserver.ts") return false;
  const match = source.match(/\btestConnection\s*:[\s\S]*?(?=\n\s{2}[A-Za-z_]\w*\s*:)/);
  if (!match) return false;
  const block = match[0];
  const claimsSuccess = /success\s*:\s*true/.test(block);
  const admitsNoProbe = /لا نستدعي API|لم يُنفذ طلب خارجي|isConfigured|key_hint/.test(block);
  const hasRealProbe = /\b(?:fetch|axios|hrbChatCompletion|probe[A-Z]\w*|providerAdapter|makeRequest)\b/.test(block);
  return claimsSuccess && admitsNoProbe && !hasRealProbe;
}


export function taskProgress(task: Record<string, unknown>): number {
  if (typeof task.progress_percent === "number") return Math.max(0, Math.min(100, task.progress_percent));
  const completed = Array.isArray(task.completed_steps) ? task.completed_steps.length : 0;
  const remaining = Array.isArray(task.remaining_steps) ? task.remaining_steps.length : 0;
  return completed + remaining ? Math.round((completed / (completed + remaining)) * 100) : 0;
}

export function inspectPlatform(scope: ObserverScope, repositoryRoot = process.cwd()) {
  const files: string[] = [];
  for (const root of roots) walk(repositoryRoot, path.join(repositoryRoot, root), files);
  const terms = scopeTerms[scope];
  const matched = files.filter(file => {
    if (scope === "all") return true;
    if (terms.some(term => file.toLowerCase().includes(term))) return true;
    try { return terms.some(term => fs.readFileSync(path.join(repositoryRoot, file), "utf8").toLowerCase().includes(term)); }
    catch { return false; }
  });
  const ui = matched.filter(file => file.startsWith("client/"));
  const api = matched.filter(file => file.startsWith("server/"));
  const database = matched.filter(file => file.startsWith("drizzle/"));
  const tests = matched.filter(file => /\.(test|spec)\.[jt]sx?$/.test(file));
  const contents = (file: string) => { try { return fs.readFileSync(path.join(repositoryRoot, file), "utf8"); } catch { return ""; } };
  const mysql = matched.filter(file => hasExecutableMysql(file, contents(file)));
  const misleadingSuccess = matched.filter(file => hasMisleadingConnectionSuccess(file, contents(file)));
  const placeholders = matched.filter(file => hasOperationalPlaceholder(file, contents(file)));
  const persistenceSignals = matched.filter(file => /insert\s+into|\.insert\(|upload|putObject|transcript|journal_entries/i.test(contents(file)));
  const runtimeSha = process.env.HRB_RELEASE_COMMIT || process.env.HRB_RELEASE_SHA || process.env.GITHUB_SHA || null;
  const expectedSha = process.env.HRB_GITHUB_SHA || runtimeSha;
  const deploymentAligned = Boolean(runtimeSha && expectedSha && runtimeSha === expectedSha);
  return {
    scope, scanned_at: new Date().toISOString(),
    counts: { matched: matched.length, ui: ui.length, api: api.length, database: database.length, tests: tests.length, persistence: persistenceSignals.length, placeholders: placeholders.length },
    integration: { ui: !!ui.length, api: !!api.length, database: !!database.length, tests: !!tests.length, persistence: !!persistenceSignals.length, postgresql_clean: mysql.length === 0 },
    deployment: { runtime_sha: runtimeSha, github_sha: expectedSha, aligned: deploymentAligned, canonical_url: process.env.PUBLIC_APP_URL || "https://hrb.it.com", server: process.env.HOSTNAME || "unknown" },
    readiness: Math.round([!!ui.length, !!api.length, !!database.length, !!tests.length, !!persistenceSignals.length, mysql.length === 0, placeholders.length === 0].filter(Boolean).length / 7 * 100),
    files: matched.slice(0, 80), mysql_files: mysql.slice(0, 30), placeholder_files: placeholders.slice(0, 30), misleading_success_files: misleadingSuccess.slice(0, 30),
    findings: [
      ...(!ui.length ? ["لا توجد واجهة مثبتة لهذا النطاق"] : []),
      ...(!api.length ? ["لا توجد طبقة API مثبتة لهذا النطاق"] : []),
      ...(!database.length ? ["لا يوجد مخطط قاعدة بيانات مثبت لهذا النطاق"] : []),
      ...(!tests.length ? ["لا توجد اختبارات مرتبطة بهذا النطاق"] : []),
      ...(!persistenceSignals.length ? ["لا يوجد دليل على التخزين الفعلي لهذا النطاق"] : []),
      ...(placeholders.length ? [`توجد وظائف شكلية أو غير مكتملة في ${placeholders.length} ملفًا`] : []),
      ...(misleadingSuccess.length ? [`توجد حالة نجاح مضللة في ${misleadingSuccess.length} ملفًا؛ لا يوجد اتصال API فعلي`] : []),
      ...(scope === "deployment" && !deploymentAligned ? ["لم تثبت مطابقة SHA بين GitHub وHRB705 والرابط"] : []),
      ...(mysql.length ? [`توجد بقايا MySQL في ${mysql.length} ملفًا ضمن النطاق`] : []),
    ],
  };
}

export function readObserverOverview(repositoryRoot = process.cwd()) {
  const ledger = JSON.parse(fs.readFileSync(path.join(repositoryRoot, "docs/operations/TASK_LEDGER.json"), "utf8"));
  const tasks = (Array.isArray(ledger.tasks) ? ledger.tasks : []).map((task: Record<string, unknown>) => ({
    task_id: task.task_id ?? task.id, objective: task.objective ?? task.title, assigned_executor: task.assigned_executor,
    status: task.status, progress_percent: taskProgress(task),
    blockers: Array.isArray(task.blockers) ? task.blockers : [], evidence_links: Array.isArray(task.evidence_links) ? task.evidence_links : [],
  }));
  return { generated_at: new Date().toISOString(), overall_progress_percent: tasks.length ? Math.round(tasks.reduce((s: number, t: {progress_percent:number}) => s + t.progress_percent, 0) / tasks.length) : 0, tasks };
}
