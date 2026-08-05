import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const ledgerPath = path.join(root, "docs/operations/TASK_LEDGER.json");
const outputDir = path.join(root, "artifacts/execution-pulse");
const ledger = JSON.parse(fs.readFileSync(ledgerPath, "utf8"));
const tasks = Array.isArray(ledger.tasks) ? ledger.tasks : [];

const progressByStatus = {
  RECEIVED: 5, VALIDATED: 10, QUEUED: 15, NOT_STARTED: 0,
  RUNNING: 45, IN_PROGRESS: 45, RETRYING: 35,
  WAITING_EXTERNAL: 55, VERIFYING: 80,
  COMPLETED: 100, SUPERSEDED: 100,
  BLOCKED: 25, FAILED: 20, CANDIDATE_REMOVAL: 50,
};

function taskProgress(task) {
  if (Number.isFinite(task.progress_percent)) return Math.max(0, Math.min(100, task.progress_percent));
  const completed = Array.isArray(task.completed_steps) ? task.completed_steps.length : 0;
  const remaining = Array.isArray(task.remaining_steps) ? task.remaining_steps.length : 0;
  if (completed + remaining > 0) return Math.round((completed / (completed + remaining)) * 100);
  return progressByStatus[task.status] ?? 0;
}

const enriched = tasks.map((task) => ({
  task_id: task.task_id,
  objective: task.objective,
  executor: task.assigned_executor ?? "UNASSIGNED",
  connector: task.connector ?? "NONE",
  status: task.status,
  progress_percent: taskProgress(task),
  heartbeat_at: task.heartbeat_at ?? null,
  result: task.result ?? null,
  blockers: task.blockers ?? [],
  evidence_links: task.evidence_links ?? [],
}));

const overall = enriched.length
  ? Math.round(enriched.reduce((sum, task) => sum + task.progress_percent, 0) / enriched.length)
  : 0;
const counts = enriched.reduce((acc, task) => {
  acc[task.status] = (acc[task.status] ?? 0) + 1;
  return acc;
}, {});

let changedFiles = [];
try {
  changedFiles = JSON.parse(process.env.HRB_CHANGED_FILES || "[]");
} catch {
  changedFiles = ["INVALID_HRB_CHANGED_FILES"];
}

const report = {
  generated_at: new Date().toISOString(),
  repository: process.env.GITHUB_REPOSITORY ?? "halavhrb-core/hrb-engine",
  branch: process.env.GITHUB_REF_NAME ?? "hrb-phase3-orchestration",
  commit_sha: process.env.GITHUB_SHA ?? null,
  trigger: process.env.GITHUB_EVENT_NAME ?? "local",
  reported_executor: process.env.HRB_EXECUTOR ?? "Codex/GitHub",
  command_summary: process.env.HRB_COMMAND_SUMMARY ?? "Repository update",
  overall_progress_percent: overall,
  status_counts: counts,
  changed_files: changedFiles,
  tasks: enriched,
};

fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(path.join(outputDir, "latest.json"), `${JSON.stringify(report, null, 2)}\n`);

const lines = [
  "# نبض تنفيذ HRB",
  "",
  `- **النتيجة:** ${report.command_summary}`,
  `- **المنفذ:** ${report.reported_executor}`,
  `- **نسبة الإنجاز المسجلة:** ${overall}%`,
  `- **Commit:** ${report.commit_sha ?? "محلي"}`,
  `- **الفرع:** ${report.branch}`,
  `- **الملفات المتغيرة:** ${changedFiles.length}`,
  "",
  "## حالة المهام",
  "",
  "| المهمة | المنفذ | الحالة | الإنجاز | العائق |",
  "|---|---|---:|---:|---|",
  ...enriched.map((task) => `| ${task.task_id} — ${task.objective} | ${task.executor} | ${task.status} | ${task.progress_percent}% | ${task.blockers.join("؛ ") || "لا يوجد"} |`),
  "",
  "## الملفات المتغيرة",
  "",
  ...(changedFiles.length ? changedFiles.map((file) => `- \`${file}\``) : ["- لا توجد ملفات مسجلة."]),
];
const markdown = `${lines.join("\n")}\n`;
fs.writeFileSync(path.join(outputDir, "latest.md"), markdown);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
console.log(JSON.stringify({ overall_progress_percent: overall, task_count: enriched.length, counts }));
