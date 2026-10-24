-- CP-03 durable content production jobs and stage attempts.
-- Additive only: no provider is called and no content is published by this migration.

BEGIN;

CREATE TABLE IF NOT EXISTS content_jobs (
  job_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  idempotency_key varchar(128) NOT NULL,
  request_sha256 char(64) NOT NULL,
  pipeline_sha256 char(64) NOT NULL,
  status varchar(24) NOT NULL DEFAULT 'PENDING',
  current_stage varchar(32),
  input_json jsonb NOT NULL,
  result_json jsonb,
  cost_micros bigint NOT NULL DEFAULT 0,
  approved_by varchar(64),
  approval_reference varchar(128),
  approved_at timestamptz,
  lease_owner varchar(128),
  lease_token uuid,
  lease_expires_at timestamptz,
  heartbeat_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CONSTRAINT content_jobs_tenant_job_uq UNIQUE (tenant_id, job_id),
  CONSTRAINT content_jobs_tenant_idempotency_uq UNIQUE (tenant_id, idempotency_key),
  CONSTRAINT content_jobs_request_hash_check CHECK (request_sha256 ~ '^[a-f0-9]{64}$'),
  CONSTRAINT content_jobs_pipeline_hash_check CHECK (pipeline_sha256 ~ '^[a-f0-9]{64}$'),
  CONSTRAINT content_jobs_cost_check CHECK (cost_micros >= 0),
  CONSTRAINT content_jobs_approval_shape_check CHECK (
    (approved_by IS NULL AND approval_reference IS NULL AND approved_at IS NULL)
    OR
    (approved_by IS NOT NULL AND approval_reference IS NOT NULL AND approved_at IS NOT NULL)
  ),
  CONSTRAINT content_jobs_status_check CHECK (
    status IN ('PENDING','RUNNING','WAITING_RETRY','REVIEW_REQUIRED','COMPLETED','FAILED','CANCELLED')
  ),
  CONSTRAINT content_jobs_lease_shape_check CHECK (
    (lease_owner IS NULL AND lease_token IS NULL AND lease_expires_at IS NULL)
    OR
    (lease_owner IS NOT NULL AND lease_token IS NOT NULL AND lease_expires_at IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS content_jobs_tenant_status_idx
  ON content_jobs (tenant_id, status, updated_at);

CREATE INDEX IF NOT EXISTS content_jobs_reclaim_idx
  ON content_jobs (lease_expires_at)
  WHERE status = 'RUNNING' AND lease_expires_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS content_stage_runs (
  tenant_id varchar(64) NOT NULL,
  job_id uuid NOT NULL,
  stage_id varchar(32) NOT NULL,
  attempt integer NOT NULL,
  idempotency_key varchar(128) NOT NULL,
  input_sha256 char(64) NOT NULL,
  provider_slot varchar(32) NOT NULL,
  status varchar(16) NOT NULL DEFAULT 'RUNNING',
  output_json jsonb,
  cost_micros bigint NOT NULL DEFAULT 0,
  error_code varchar(64),
  started_at timestamptz NOT NULL DEFAULT now(),
  heartbeat_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  CONSTRAINT content_stage_runs_pk PRIMARY KEY (tenant_id, job_id, stage_id, attempt),
  CONSTRAINT content_stage_runs_job_fk
    FOREIGN KEY (tenant_id, job_id)
    REFERENCES content_jobs(tenant_id, job_id) ON DELETE RESTRICT,
  CONSTRAINT content_stage_runs_idempotency_uq
    UNIQUE (tenant_id, job_id, stage_id, idempotency_key),
  CONSTRAINT content_stage_runs_attempt_check CHECK (attempt > 0),
  CONSTRAINT content_stage_runs_hash_check CHECK (input_sha256 ~ '^[a-f0-9]{64}$'),
  CONSTRAINT content_stage_runs_cost_check CHECK (cost_micros >= 0),
  CONSTRAINT content_stage_runs_status_check CHECK (
    status IN ('RUNNING','SUCCEEDED','RETRYABLE','FAILED','CANCELLED')
  ),
  CONSTRAINT content_stage_runs_stage_check CHECK (
    stage_id IN ('BRIEF','ARTICLE','CAMPAIGN_COPY','SCRIPT_STORYBOARD','VISUAL_ASSETS',
      'VOICE_CAPTIONS','VIDEO_COMPOSE','REVIEW','PUBLISH_DRAFT')
  ),
  CONSTRAINT content_stage_runs_provider_check CHECK (
    provider_slot IN ('HRB_TEXT','HRB_IMAGE','EXTERNAL_VIDEO','EXTERNAL_VOICE','HRB_FFMPEG','OFFICIAL_CHANNEL')
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS content_stage_runs_one_active_or_success_idx
  ON content_stage_runs (tenant_id, job_id, stage_id)
  WHERE status IN ('RUNNING','SUCCEEDED');

CREATE INDEX IF NOT EXISTS content_stage_runs_tenant_job_idx
  ON content_stage_runs (tenant_id, job_id, stage_id, attempt DESC);

CREATE TABLE IF NOT EXISTS content_job_events (
  event_id bigserial PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  job_id uuid NOT NULL,
  event_type varchar(64) NOT NULL,
  stage_id varchar(32),
  payload_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT content_job_events_job_fk
    FOREIGN KEY (tenant_id, job_id)
    REFERENCES content_jobs(tenant_id, job_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS content_job_events_tenant_job_idx
  ON content_job_events (tenant_id, job_id, created_at, event_id);

CREATE OR REPLACE FUNCTION prevent_content_job_event_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'content_job_events is append-only';
END;
$$;

DROP TRIGGER IF EXISTS content_job_events_immutable ON content_job_events;
CREATE TRIGGER content_job_events_immutable
  BEFORE UPDATE OR DELETE ON content_job_events
  FOR EACH ROW EXECUTE FUNCTION prevent_content_job_event_mutation();

COMMIT;
