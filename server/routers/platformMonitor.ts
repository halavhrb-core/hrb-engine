import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { adminProcedure, router } from "../_core/trpc";

type LedgerTask = {
  task_id: string;
  objective: string;
  assigned_executor?: string;
  connector?: string;
  status: string;
  progress_percent?: number;
  completed_steps?: string[];
  remaining_steps?: string[];
  blockers?: string[];
  result?: string | null;
  evidence_links?: string[];
};

type Ledger = { updated_at?: string; tasks?: LedgerTask[] };

const ROOT = process.cwd();
const LEDGER_PATH = path.join(ROOT, "docs/operations/TASK_LEDGER.json");
const CURRENT_STATE_PATH = path.join(ROOT, "docs/operations/CURRENT_STATE.md");

const progressByStatus: Record<string, number> = {
  RECEIVED: 5, VALIDATED: 10, QUEUED: 15, NOT_STARTED: 0,
  RUNNING: 45, IN_PROGRESS: 45, RETRYING: 35, WAITING_EXTERNAL: 55,
  VERIFYING: 80, COMPLETED: 100, SUPERSEDED: 100, BLOCKED: 25,
  FAILED: 20, CANDIDATE_REMOVAL: 50,
};

function readLedger(): Ledger {
  return JSON.parse(fs.readFileSync(LEDGER_PATH, "utf8")) as Ledger;
}

function taskProgress(task: LedgerTask) {
  if (Number.isFinite(task.progress_percent)) return Math.max(0, Math.min(100, task.progress_percent!));
  const completed = task.completed_steps?.length ?? 0;
  const remaining = task.remaining_steps?.length ?? 0;
  return completed + remaining > 0
    ? Math.round((completed / (completed + remaining)) * 100)
    : (progressByStatus[task.status] ?? 0);
}

function snapshot() {
  const ledger = readLedger();
  const tasks = (ledger.tasks ?? []).map(task => ({ ...task, progress_percent: taskProgress(task) }));
  const overall = tasks.length
    ? Math.round(tasks.reduce((sum, task) => sum + task.progress_percent, 0) / tasks.length)
    : 0;
  const active = tasks.filter(task => ["RUNNING", "IN_PROGRESS", "VERIFYING", "WAITING_EXTERNAL", "RETRYING"].includes(task.status));
  const blocked = tasks.filter(task => task.status === "BLOCKED" || (task.blockers?.length ?? 0) > 0);
  return {
    generated_at: new Date().toISOString(),
    data_source: "docs/operations/TASK_LEDGER.json",
    ledger_updated_at: ledger.updated_at ?? null,
    overall_progress_percent: overall,
    tasks,
    active,
    blocked,
    current_state: fs.existsSync(CURRENT_STATE_PATH) ? fs.readFileSync(CURRENT_STATE_PATH, "utf8") : "",
  };
}

function answerQuestion(question: string) {
  const state = snapshot();
  const normalized = question.trim().toLowerCase();
  const tokens = normalized.split(/\s+/).filter(token => token.length > 2);
  const matches = state.tasks.filter(task => {
    const haystack = [task.task_id, task.objective, ...(task.completed_steps ?? []), ...(task.remaining_steps ?? [])]
      .join(" ").toLowerCase();
    return tokens.some(token => haystack.includes(token));
  });
  const scoped = matches.length ? matches : state.tasks;
  return {
    question,
    scope: matches.length ? "MATCHED_TASKS" : "PLATFORM",
    summary: matches.length
      ? `وجدت ${matches.length} مهمة مرتبطة بالسؤال من السجل المركزي.`
      : "لم أجد نطاقًا مطابقًا بالاسم؛ أعرض حالة المنصة المسجلة دون اختلاق نتائج فحص.",
    progress_percent: scoped.length
      ? Math.round(scoped.reduce((sum, task) => sum + task.progress_percent, 0) / scoped.length)
      : 0,
    findings: scoped.map(task => ({
      task_id: task.task_id,
      objective: task.objective,
      status: task.status,
      executor: task.assigned_executor ?? "UNASSIGNED",
      progress_percent: task.progress_percent,
      blockers: task.blockers ?? [],
      remaining: task.remaining_steps ?? [],
      evidence_links: task.evidence_links ?? [],
    })),
    limitation: "هذه النتيجة مبنية على الأدلة المسجلة فقط؛ فحص الواجهة والخادم وقاعدة البيانات يُضاف عبر موصلات التنفيذ ولا يُفترض تلقائيًا.",
  };
}

export const platformMonitorRouter = router({
  status: adminProcedure.query(() => snapshot()),
  ask: adminProcedure
    .input(z.object({ question: z.string().trim().min(3).max(500) }))
    .mutation(({ input }) => answerQuestion(input.question)),

  // Health aggregation حقيقي — لا mock، لا أرقام افتراضية
  healthCheck: adminProcedure.mutation(async () => {
    const results: Record<string, { status: string; latency_ms?: number; detail?: string }> = {};
    const start = Date.now();

    // 1. Database
    const dbUrl = process.env.DATABASE_URL ?? '';
    if (!dbUrl) {
      results.database = { status: 'NOT_CONFIGURED' };
    } else if (dbUrl.startsWith('mysql://') || dbUrl.startsWith('mysql2://')) {
      results.database = { status: 'BLOCKED_CONNECTOR', detail: 'mysql:// — PostgreSQL required' };
    } else {
      const t0 = Date.now();
      try {
        const { Pool } = await import('pg');
        const pool = new Pool({ connectionString: dbUrl, connectionTimeoutMillis: 3000 });
        const res = await pool.query('SELECT current_database()');
        await pool.end().catch(() => {});
        results.database = { status: 'ACTIVE', latency_ms: Date.now() - t0, detail: `db=${res.rows[0]?.current_database}` };
      } catch (err) {
        results.database = { status: 'DEGRADED', latency_ms: Date.now() - t0, detail: String((err as Error).message).substring(0, 60) };
      }
    }

    // 2. OpenAI
    const openaiKey = process.env.OPENAI_API_KEY ?? '';
    if (!openaiKey) {
      results.openai = { status: 'NOT_CONFIGURED' };
    } else {
      const t0 = Date.now();
      try {
        const res = await fetch('https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${openaiKey}` }, signal: AbortSignal.timeout(5000) });
        results.openai = { status: res.ok ? 'ACTIVE' : res.status === 401 ? 'AUTH_FAILED' : 'DEGRADED', latency_ms: Date.now() - t0 };
      } catch { results.openai = { status: 'DEGRADED', latency_ms: Date.now() - t0 }; }
    }

    // 3. DeepSeek
    const deepseekKey = process.env.DEEPSEEK_API_KEY ?? '';
    if (!deepseekKey) {
      results.deepseek = { status: 'NOT_CONFIGURED' };
    } else {
      const t0 = Date.now();
      try {
        const res = await fetch('https://api.deepseek.com/v1/models', { headers: { Authorization: `Bearer ${deepseekKey}` }, signal: AbortSignal.timeout(5000) });
        results.deepseek = { status: res.ok ? 'ACTIVE' : res.status === 401 ? 'AUTH_FAILED' : 'DEGRADED', latency_ms: Date.now() - t0 };
      } catch { results.deepseek = { status: 'DEGRADED', latency_ms: Date.now() - t0 }; }
    }

    // 4. Manus Forge
    const forgeUrl = process.env.BUILT_IN_FORGE_API_URL ?? '';
    const forgeKey = process.env.BUILT_IN_FORGE_API_KEY ?? '';
    if (!forgeUrl || !forgeKey) {
      results.manus_forge = { status: 'NOT_CONFIGURED' };
    } else {
      const t0 = Date.now();
      try {
        const res = await fetch(`${forgeUrl}/v1/models`, { headers: { Authorization: `Bearer ${forgeKey}` }, signal: AbortSignal.timeout(5000) });
        results.manus_forge = { status: res.ok ? 'ACTIVE' : 'DEGRADED', latency_ms: Date.now() - t0 };
      } catch { results.manus_forge = { status: 'DEGRADED', latency_ms: Date.now() - t0 }; }
    }

    return {
      checked_at: new Date().toISOString(),
      total_latency_ms: Date.now() - start,
      services: results,
      summary: {
        active: Object.values(results).filter(r => r.status === 'ACTIVE').length,
        degraded: Object.values(results).filter(r => r.status === 'DEGRADED').length,
        blocked: Object.values(results).filter(r => ['BLOCKED_CONNECTOR', 'NOT_CONFIGURED', 'AUTH_FAILED'].includes(r.status)).length,
      },
    };
  }),
});
