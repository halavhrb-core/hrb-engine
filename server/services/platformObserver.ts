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


// Preserve the historical monitor's weighting. Never present a default weight as
// a measurement, a current production result or an individual task's actual progress.
const STATUS_PROGRESS: Record<string, number> = {
  RECEIVED: 5,
  VALIDATED: 10,
  QUEUED: 15,
  NOT_STARTED: 0,
  RUNNING: 45,
  IN_PROGRESS: 45,
  RETRYING: 35,
  WAITING_EXTERNAL: 55,
  VERIFYING: 80,
  COMPLETED: 100,
  SUPERSEDED: 100,
  BLOCKED: 25,
  BLOCKED_CONNECTOR: 25,
  FAILED: 20,
  CANDIDATE_REMOVAL: 50,
};

type LedgerRow = Record<string, unknown>;
const textList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && !!v.trim()) : [];

function progress(task: LedgerRow) {
  if (typeof task.progress_percent === "number" && Number.isFinite(task.progress_percent))
    return { source: "recorded", value: Math.max(0, Math.min(100, task.progress_percent)) };
  const completed = Array.isArray(task.completed_steps) ? task.completed_steps.length : 0;
  const remaining = Array.isArray(task.remaining_steps) ? task.remaining_steps.length : 0;
  if (completed + remaining > 0)
    return { source: "steps", value: Math.round(completed / (completed + remaining) * 100) };
  const status = String(task.status ?? "");
  if (Object.hasOwn(STATUS_PROGRESS, status))
    return { source: "status", value: STATUS_PROGRESS[status] };
  return { source: "missing", value: 0 };
}

export function taskProgress(task: LedgerRow): number {
  return progress(task).value;
}

function ledgerRow(task: LedgerRow) {
  if (!task || typeof task !== "object" || Array.isArray(task)) throw new Error("INVALID_TASK_RECORD");
  const status = String(task.status ?? "UNKNOWN");
  const blockers = textList(task.blockers);
  const result = progress(task);
  return {
    task_id: String(task.task_id ?? task.id ?? ""),
    objective: String(task.objective ?? task.title ?? "مهمة بلا وصف"),
    assigned_executor: typeof task.assigned_executor === "string" ? task.assigned_executor : null,
    updated_at: typeof task.updated_at === "string" ? task.updated_at : null,
    status, progress_percent: result.value, progress_source: result.source,
    blockers, evidence_links: textList(task.evidence_links),
    completed_steps: textList(task.completed_steps), remaining_steps: textList(task.remaining_steps),
    active: ["RUNNING", "IN_PROGRESS", "VERIFYING", "WAITING_EXTERNAL", "RETRYING"].includes(status),
    flagged: status.includes("BLOCKED") || blockers.length > 0,
    closed: ["COMPLETED", "SUPERSEDED", "DEPLOYED_VERIFIED"].includes(status),
  };
}

type Task = ReturnType<typeof ledgerRow>;

export function summarizeTasks(tasks: Task[]) {
  const missing = tasks.filter(t => t.progress_source === "missing").length;
  const weighted = tasks.filter(t => t.progress_source === "status").length;
  return {
    total: tasks.length, missing, weighted,
    active: tasks.filter(t => t.active).length,
    flagged: tasks.filter(t => t.flagged).length,
    overlap: tasks.filter(t => t.flagged && t.active).length,
    closed_flagged: tasks.filter(t => t.flagged && t.closed).length,
    overall_progress_percent: tasks.length > missing
      ? Math.round(tasks.reduce((sum, t) => sum + t.progress_percent, 0) / tasks.length)
      : null,
  };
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
  if (!Array.isArray(ledger?.tasks)) throw new Error("INVALID_TASK_LEDGER");
  const tasks: Task[] = ledger.tasks.map(ledgerRow);
  return {
    generated_at: new Date().toISOString(),
    ledger_updated_at: typeof ledger.updated_at === "string" ? ledger.updated_at : null,
    ...summarizeTasks(tasks), tasks,
  };
}
