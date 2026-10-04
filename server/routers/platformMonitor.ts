import fs from "node:fs";
import path from "node:path";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { platformOwnerProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { resolveTenantId } from "../_core/tenant";
import { runLiveReadinessCheck } from "../platform/liveReadiness";

export interface LedgerTask {
  task_id: string;
  objective: string;
  assigned_executor?: string;
  status: string;
  progress_percent?: number;
  completed_steps?: string[];
  remaining_steps?: string[];
  blockers?: string[];
  evidence_links?: string[];
}
interface Ledger {
  updated_at?: string;
  tasks?: LedgerTask[];
}

const ROOT = process.cwd();
const LEDGER_PATH = path.join(ROOT, "docs/operations/TASK_LEDGER.json");
const CURRENT_STATE_PATH = path.join(ROOT, "docs/operations/CURRENT_STATE.md");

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

function readLedger(): Ledger {
  return JSON.parse(fs.readFileSync(LEDGER_PATH, "utf8")) as Ledger;
}

function taskProgress(task: LedgerTask): number {
  if (Number.isFinite(task.progress_percent))
    return Math.max(0, Math.min(100, task.progress_percent!));
  const completed = task.completed_steps?.length ?? 0;
  const remaining = task.remaining_steps?.length ?? 0;
  if (completed + remaining > 0)
    return Math.round((completed / (completed + remaining)) * 100);
  return STATUS_PROGRESS[task.status] ?? 0;
}

export function isBlockedTaskStatus(status: string): boolean {
  return status === "BLOCKED" || status.startsWith("BLOCKED_");
}

export function hasActionableBlocker(task: LedgerTask): boolean {
  if ((task.blockers?.length ?? 0) === 0) return false;
  if (isBlockedTaskStatus(task.status)) return false;
  return [
    "RECEIVED",
    "VALIDATED",
    "QUEUED",
    "NOT_STARTED",
    "RUNNING",
    "IN_PROGRESS",
    "RETRYING",
    "WAITING_EXTERNAL",
    "VERIFYING",
    "FAILED",
  ].includes(task.status);
}

function snapshot() {
  const ledger = readLedger();
  const tasks = (ledger.tasks ?? []).map((task) => ({
    ...task,
    progress_percent: taskProgress(task),
  }));
  const overall = tasks.length
    ? Math.round(
        tasks.reduce((sum, task) => sum + task.progress_percent, 0) /
          tasks.length,
      )
    : 0;
  return {
    generated_at: new Date().toISOString(),
    data_source: "docs/operations/TASK_LEDGER.json",
    ledger_updated_at: ledger.updated_at ?? null,
    overall_progress_percent: overall,
    tasks,
    active: tasks.filter((task) =>
      [
        "RUNNING",
        "IN_PROGRESS",
        "VERIFYING",
        "WAITING_EXTERNAL",
        "RETRYING",
      ].includes(task.status),
    ),
    // "blocked" is a status, not every historical note that ever used the
    // blockers field. Keep actionable non-blocked notes separate so the command
    // center does not turn completed history into owner decisions.
    blocked: tasks.filter((task) => isBlockedTaskStatus(task.status)),
    attention: tasks.filter((task) => hasActionableBlocker(task)),
    current_state: fs.existsSync(CURRENT_STATE_PATH)
      ? fs.readFileSync(CURRENT_STATE_PATH, "utf8")
      : "",
  };
}

function answerQuestion(question: string) {
  const state = snapshot();
  const tokens = question
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length > 2);
  const matches = state.tasks.filter((task) => {
    const haystack = [
      task.task_id,
      task.objective,
      ...(task.completed_steps ?? []),
      ...(task.remaining_steps ?? []),
    ]
      .join(" ")
      .toLowerCase();
    return tokens.some((token) => haystack.includes(token));
  });
  const scoped = matches.length ? matches : state.tasks;
  return {
    question,
    scope: matches.length ? "MATCHED_TASKS" : "PLATFORM",
    summary: matches.length
      ? `وجدت ${matches.length} مهمة مرتبطة بالسؤال.`
      : "أعرض الحالة المسجلة فقط دون اختلاق نتائج.",
    progress_percent: scoped.length
      ? Math.round(
          scoped.reduce((sum, task) => sum + task.progress_percent, 0) /
            scoped.length,
        )
      : 0,
    findings: scoped.map((task) => ({
      task_id: task.task_id,
      objective: task.objective,
      status: task.status,
      executor: task.assigned_executor ?? "UNASSIGNED",
      progress_percent: task.progress_percent,
      blockers: task.blockers ?? [],
      remaining: task.remaining_steps ?? [],
      evidence_links: task.evidence_links ?? [],
    })),
    limitation:
      "النتيجة مبنية على الأدلة المسجلة؛ لا تعتبر فحصاً حياً للخادم إلا عند تشغيل healthCheck.",
  };
}

async function providerConfiguration(
  tenantId: string,
  providerType: "openai" | "deepseek",
) {
  const db = await getDb();
  if (!db) return { status: "DATABASE_UNAVAILABLE" };
  try {
    const result = await db.execute(sql`
      SELECT is_active, connection_status,
             (api_key_encrypted IS NOT NULL) AS has_encrypted_key,
             (api_endpoint IS NOT NULL) AS has_endpoint,
             last_tested_at
      FROM ai_providers
      WHERE tenant_id = ${tenantId} AND provider_type = ${providerType}
      ORDER BY is_default DESC, is_active DESC, id ASC
      LIMIT 1
    `);
    const row = result.rows[0] as
      | {
          is_active?: boolean;
          connection_status?: string | null;
          has_encrypted_key?: boolean;
          has_endpoint?: boolean;
          last_tested_at?: Date | string | null;
        }
      | undefined;
    if (!row) return { status: "NOT_CONFIGURED" };
    if (!row.is_active || !row.has_encrypted_key) {
      return {
        status: "NOT_CONFIGURED",
        detail: "encrypted provider registry",
      };
    }
    const verifiedActive =
      row.connection_status === "ACTIVE" && Boolean(row.last_tested_at);
    return {
      status: verifiedActive ? "ACTIVE" : "CONFIGURED_NOT_E2E_VERIFIED",
      detail: `registry_status=${row.connection_status ?? "NOT_CONFIGURED"}`,
      last_tested_at: row.last_tested_at ?? null,
      endpoint_configured: Boolean(row.has_endpoint),
    };
  } catch {
    return { status: "DEGRADED" };
  }
}

export const platformMonitorRouter = router({
  status: platformOwnerProcedure.query(() => snapshot()),
  ask: platformOwnerProcedure
    .input(z.object({ question: z.string().trim().min(3).max(500) }))
    .mutation(({ input }) => answerQuestion(input.question)),

  /** Owner-only one-click receipt. It uses only a PostgreSQL READ ONLY transaction. */
  liveReadiness: platformOwnerProcedure.mutation(async () =>
    runLiveReadinessCheck(process.env.DATABASE_URL),
  ),

  healthCheck: platformOwnerProcedure.mutation(async ({ ctx }) => {
    const tenantId = resolveTenantId(ctx.user);
    const services: Record<
      string,
      {
        status: string;
        latency_ms?: number;
        detail?: string;
        last_tested_at?: Date | string | null;
        endpoint_configured?: boolean;
      }
    > = {};
    const startedAt = Date.now();

    const databaseUrl = process.env.DATABASE_URL?.trim();
    if (!databaseUrl) {
      services.database = { status: "NOT_CONFIGURED" };
    } else if (
      !databaseUrl.startsWith("postgresql://") &&
      !databaseUrl.startsWith("postgres://")
    ) {
      services.database = {
        status: "BLOCKED_CONNECTOR",
        detail: "PostgreSQL required",
      };
    } else {
      const dbStartedAt = Date.now();
      try {
        const { Pool } = await import("pg");
        const pool = new Pool({
          connectionString: databaseUrl,
          connectionTimeoutMillis: 3000,
        });
        const result = await pool.query(
          "SELECT current_database() AS database_name",
        );
        await pool.end();
        services.database = {
          status: "ACTIVE",
          latency_ms: Date.now() - dbStartedAt,
          detail: `db=${String(result.rows[0]?.database_name ?? "unknown")}`,
        };
      } catch {
        services.database = {
          status: "DEGRADED",
          latency_ms: Date.now() - dbStartedAt,
        };
      }
    }

    // Provider monitoring reads configuration/state from the encrypted registry.
    // It deliberately performs no hidden external call and never loads a key into
    // the monitor. Explicit test calls belong to the governed AI gateway.
    services.openai = await providerConfiguration(tenantId, "openai");
    services.deepseek = await providerConfiguration(tenantId, "deepseek");

    const storageConfigured = Boolean(
      process.env.HRB_S3_BUCKET &&
        process.env.HRB_S3_REGION &&
        process.env.HRB_S3_ACCESS_KEY_ID &&
        process.env.HRB_S3_SECRET_ACCESS_KEY,
    );
    services.storage = {
      status: storageConfigured
        ? "CONFIGURED_NOT_E2E_VERIFIED"
        : "NOT_CONFIGURED",
      detail: storageConfigured ? "HRB-owned S3 adapter" : undefined,
    };
    services.voice = {
      status:
        process.env.HRB_VOICE_EXTERNAL_PROCESSING_ENABLED === "true" &&
        storageConfigured
          ? "CONFIGURED_NOT_E2E_VERIFIED"
          : "DISABLED",
    };
    services.real_data_gate = { status: "CLOSED" };

    return {
      checked_at: new Date().toISOString(),
      total_latency_ms: Date.now() - startedAt,
      external_provider_probes_performed: false,
      provider_secret_values_loaded: false,
      services,
      summary: {
        active: Object.values(services).filter(
          (service) => service.status === "ACTIVE",
        ).length,
        degraded: Object.values(services).filter(
          (service) => service.status === "DEGRADED",
        ).length,
        blocked: Object.values(services).filter((service) =>
          [
            "BLOCKED_CONNECTOR",
            "NOT_CONFIGURED",
            "AUTH_FAILED",
            "DISABLED",
            "CLOSED",
          ].includes(service.status),
        ).length,
      },
    };
  }),
});
