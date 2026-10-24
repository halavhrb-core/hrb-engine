import {
  bigserial, bigint, char, check, foreignKey, index, integer, jsonb,
  pgTable, primaryKey, timestamp, unique, uniqueIndex, uuid, varchar,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const contentJobs = pgTable("content_jobs", {
  jobId: uuid("job_id").primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  idempotencyKey: varchar("idempotency_key", { length: 128 }).notNull(),
  requestSha256: char("request_sha256", { length: 64 }).notNull(),
  pipelineSha256: char("pipeline_sha256", { length: 64 }).notNull(),
  status: varchar("status", {
    length: 24,
    enum: ["PENDING", "RUNNING", "WAITING_RETRY", "REVIEW_REQUIRED", "COMPLETED", "FAILED", "CANCELLED"],
  }).notNull().default("PENDING"),
  currentStage: varchar("current_stage", { length: 32 }),
  inputJson: jsonb("input_json").$type<Record<string, unknown>>().notNull(),
  resultJson: jsonb("result_json").$type<Record<string, unknown>>(),
  costMicros: bigint("cost_micros", { mode: "number" }).notNull().default(0),
  approvedBy: varchar("approved_by", { length: 64 }),
  approvalReference: varchar("approval_reference", { length: 128 }),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  leaseOwner: varchar("lease_owner", { length: 128 }),
  leaseToken: uuid("lease_token"),
  leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
  heartbeatAt: timestamp("heartbeat_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
}, table => [
  unique("content_jobs_tenant_job_uq").on(table.tenantId, table.jobId),
  unique("content_jobs_tenant_idempotency_uq").on(table.tenantId, table.idempotencyKey),
  index("content_jobs_tenant_status_idx").on(table.tenantId, table.status, table.updatedAt),
  index("content_jobs_reclaim_idx").on(table.leaseExpiresAt).where(
    sql`${table.status} = 'RUNNING' AND ${table.leaseExpiresAt} IS NOT NULL`,
  ),
  check("content_jobs_request_hash_check", sql`${table.requestSha256} ~ '^[a-f0-9]{64}$'`),
  check("content_jobs_pipeline_hash_check", sql`${table.pipelineSha256} ~ '^[a-f0-9]{64}$'`),
  check("content_jobs_cost_check", sql`${table.costMicros} >= 0`),
  check("content_jobs_approval_shape_check", sql`
    (${table.approvedBy} IS NULL AND ${table.approvalReference} IS NULL AND ${table.approvedAt} IS NULL)
    OR
    (${table.approvedBy} IS NOT NULL AND ${table.approvalReference} IS NOT NULL AND ${table.approvedAt} IS NOT NULL)
  `),
  check("content_jobs_status_check", sql`${table.status} IN ('PENDING','RUNNING','WAITING_RETRY','REVIEW_REQUIRED','COMPLETED','FAILED','CANCELLED')`),
  check("content_jobs_lease_shape_check", sql`
    (${table.leaseOwner} IS NULL AND ${table.leaseToken} IS NULL AND ${table.leaseExpiresAt} IS NULL)
    OR
    (${table.leaseOwner} IS NOT NULL AND ${table.leaseToken} IS NOT NULL AND ${table.leaseExpiresAt} IS NOT NULL)
  `),
]);

export const contentStageRuns = pgTable("content_stage_runs", {
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  jobId: uuid("job_id").notNull(),
  stageId: varchar("stage_id", { length: 32 }).notNull(),
  attempt: integer("attempt").notNull(),
  idempotencyKey: varchar("idempotency_key", { length: 128 }).notNull(),
  inputSha256: char("input_sha256", { length: 64 }).notNull(),
  providerSlot: varchar("provider_slot", { length: 32 }).notNull(),
  status: varchar("status", {
    length: 16,
    enum: ["RUNNING", "SUCCEEDED", "RETRYABLE", "FAILED", "CANCELLED"],
  }).notNull().default("RUNNING"),
  outputJson: jsonb("output_json").$type<Record<string, unknown>>(),
  costMicros: bigint("cost_micros", { mode: "number" }).notNull().default(0),
  errorCode: varchar("error_code", { length: 64 }),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  heartbeatAt: timestamp("heartbeat_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
}, table => [
  primaryKey({ columns: [table.tenantId, table.jobId, table.stageId, table.attempt], name: "content_stage_runs_pk" }),
  unique("content_stage_runs_idempotency_uq").on(table.tenantId, table.jobId, table.stageId, table.idempotencyKey),
  uniqueIndex("content_stage_runs_one_active_or_success_idx").on(table.tenantId, table.jobId, table.stageId).where(
    sql`${table.status} IN ('RUNNING','SUCCEEDED')`,
  ),
  index("content_stage_runs_tenant_job_idx").on(table.tenantId, table.jobId, table.stageId, table.attempt),
  check("content_stage_runs_attempt_check", sql`${table.attempt} > 0`),
  check("content_stage_runs_hash_check", sql`${table.inputSha256} ~ '^[a-f0-9]{64}$'`),
  check("content_stage_runs_cost_check", sql`${table.costMicros} >= 0`),
  check("content_stage_runs_status_check", sql`${table.status} IN ('RUNNING','SUCCEEDED','RETRYABLE','FAILED','CANCELLED')`),
  foreignKey({
    columns: [table.tenantId, table.jobId],
    foreignColumns: [contentJobs.tenantId, contentJobs.jobId],
    name: "content_stage_runs_job_fk",
  }).onDelete("restrict"),
]);

export const contentJobEvents = pgTable("content_job_events", {
  eventId: bigserial("event_id", { mode: "number" }).primaryKey(),
  tenantId: varchar("tenant_id", { length: 64 }).notNull(),
  jobId: uuid("job_id").notNull(),
  eventType: varchar("event_type", { length: 64 }).notNull(),
  stageId: varchar("stage_id", { length: 32 }),
  payloadJson: jsonb("payload_json").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  index("content_job_events_tenant_job_idx").on(table.tenantId, table.jobId, table.createdAt, table.eventId),
  foreignKey({
    columns: [table.tenantId, table.jobId],
    foreignColumns: [contentJobs.tenantId, contentJobs.jobId],
    name: "content_job_events_job_fk",
  }).onDelete("restrict"),
]);

export type ContentJob = typeof contentJobs.$inferSelect;
export type ContentStageRun = typeof contentStageRuns.$inferSelect;
export type ContentJobEvent = typeof contentJobEvents.$inferSelect;
