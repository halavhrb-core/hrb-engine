import { TRPCError } from "@trpc/server";
import { isActivePlatformObserverOwner } from "../auth/platformOwner";
import { readObserverOverview, summarizeTasks } from "../services/platformObserver";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { platformOwnerProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { runLiveReadinessCheck } from "../platform/liveReadiness";

const monitorProcedure = platformOwnerProcedure.use(({ ctx, next }) => {
  if (!isActivePlatformObserverOwner(ctx.user))
    throw new TRPCError({ code: "FORBIDDEN", message: "Owner platform scope required" });
  return next();
});

function snapshot() {
  const { tasks, ...summary } = readObserverOverview();
  const compact = (task: typeof tasks[number]) => ({
    task_id: task.task_id, objective: task.objective, status: task.status,
    updated_at: task.updated_at, blockers: task.blockers,
    progress_percent: task.progress_percent, progress_source: task.progress_source,
  });
  return {
    ...summary, data_source: "docs/operations/TASK_LEDGER.json",
    active: tasks.filter(task => task.active && !task.closed).map(compact),
    blocked: tasks.filter(task => task.flagged && !task.closed).map(compact),
  };
}

function answerQuestion(question: string) {
  const state = readObserverOverview();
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
    progress_percent: summarizeTasks(scoped).overall_progress_percent,
    findings: scoped.map((task) => ({
      task_id: task.task_id,
      objective: task.objective,
      status: task.status,
      executor: task.assigned_executor ?? "UNASSIGNED",
      progress_percent: task.progress_source === "missing" ? null : task.progress_percent,
      progress_source: task.progress_source,
      blockers: task.blockers ?? [],
      remaining: task.remaining_steps ?? [],
      evidence_links: task.evidence_links ?? [],
    })),
    limitation:
      "النتيجة مبنية على الأدلة المسجلة؛ لا تعتبر فحصاً حياً للخادم إلا عند تشغيل healthCheck.",
  };
}

async function providerConfiguration(providerType: "openai" | "deepseek") {
  const db = await getDb();
  if (!db) return { status: "DATABASE_UNAVAILABLE" };
  try {
    const result = await db.execute(sql`
      SELECT is_active, connection_status,
             (api_key_encrypted IS NOT NULL) AS has_encrypted_key,
             (api_endpoint IS NOT NULL) AS has_endpoint,
             last_tested_at
      FROM ai_providers
      WHERE provider_type = ${providerType}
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
    return {
      status: "CONFIGURED_NOT_E2E_VERIFIED",
      detail: `registry_status=${row.connection_status ?? "NOT_CONFIGURED"}`,
      last_tested_at: row.last_tested_at ?? null,
      endpoint_configured: Boolean(row.has_endpoint),
    };
  } catch {
    return { status: "DEGRADED" };
  }
}

export const platformMonitorRouter = router({
  status: monitorProcedure.query(() => snapshot()),
  ask: monitorProcedure
    .input(z.object({ question: z.string().trim().min(3).max(500) }))
    .mutation(({ input }) => answerQuestion(input.question)),

  /** Owner-only one-click receipt. It uses only a PostgreSQL READ ONLY transaction. */
  liveReadiness: platformOwnerProcedure.mutation(async () =>
    runLiveReadinessCheck(process.env.DATABASE_URL),
  ),

  healthCheck: platformOwnerProcedure.mutation(async () => {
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
    services.openai = await providerConfiguration("openai");
    services.deepseek = await providerConfiguration("deepseek");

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
