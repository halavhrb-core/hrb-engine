BEGIN;

ALTER TABLE smart_capture_sessions
  DROP CONSTRAINT IF EXISTS smart_capture_sessions_target_type_check;
ALTER TABLE smart_capture_sessions
  ADD CONSTRAINT smart_capture_sessions_target_type_check CHECK (
    target_type IN ('factory','warehouse','store','office','farm','site','home','construction','facility','other')
  );

ALTER TABLE smart_capture_sessions
  ADD COLUMN IF NOT EXISTS discovery_status varchar(32) NOT NULL DEFAULT 'NOT_STARTED',
  ADD COLUMN IF NOT EXISTS structure_confirmed boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS declared_floor_count integer,
  ADD COLUMN IF NOT EXISTS declared_zone_count integer,
  ADD COLUMN IF NOT EXISTS structure_attested_at timestamptz,
  ADD COLUMN IF NOT EXISTS spatial_coverage_percent numeric(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS measurement_percent numeric(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS structure_percent numeric(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS readiness_percent numeric(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS gap_audit_percent numeric(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS final_report jsonb,
  ADD COLUMN IF NOT EXISTS discovery_report jsonb;

CREATE TABLE IF NOT EXISTS smart_capture_zones (
  zone_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  session_id uuid NOT NULL,
  parent_zone_id uuid,
  floor_no integer NOT NULL DEFAULT 0,
  zone_type varchar(40) NOT NULL,
  name_ar varchar(200) NOT NULL,
  indoor boolean NOT NULL DEFAULT true,
  criticality varchar(16) NOT NULL DEFAULT 'NORMAL'
    CHECK (criticality IN ('LOW','NORMAL','HIGH','CRITICAL')),
  requires_dimensions boolean NOT NULL DEFAULT true,
  length_m numeric(12,3),
  width_m numeric(12,3),
  height_m numeric(12,3),
  area_m2 numeric(14,3),
  measurement_source varchar(20)
    CHECK (measurement_source IS NULL OR measurement_source IN ('MANUAL','LASER','TAPE','PLAN','LIDAR','AR')),
  measurement_confirmed boolean NOT NULL DEFAULT false,
  ai_discovered boolean NOT NULL DEFAULT true,
  user_confirmed boolean NOT NULL DEFAULT false,
  coverage_percent numeric(5,2) NOT NULL DEFAULT 0,
  audit_status varchar(20) NOT NULL DEFAULT 'NOT_RUN'
    CHECK (audit_status IN ('NOT_RUN','NEEDS_MORE','PASS')),
  audit_round smallint NOT NULL DEFAULT 0 CHECK (audit_round BETWEEN 0 AND 5),
  audit_report jsonb,
  ai_report jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT smart_capture_zones_session_fk
    FOREIGN KEY (tenant_id, session_id)
    REFERENCES smart_capture_sessions(tenant_id, session_id)
    ON DELETE CASCADE,
  CONSTRAINT smart_capture_zones_tenant_zone_uq UNIQUE (tenant_id, zone_id),
  CONSTRAINT smart_capture_zones_positive_measurements_ck CHECK (
    (length_m IS NULL OR length_m > 0) AND
    (width_m IS NULL OR width_m > 0) AND
    (height_m IS NULL OR height_m > 0) AND
    (area_m2 IS NULL OR area_m2 > 0)
  )
);

CREATE INDEX IF NOT EXISTS smart_capture_zones_session_idx
  ON smart_capture_zones(tenant_id, session_id, floor_no, created_at);

ALTER TABLE smart_capture_zones
  ADD COLUMN IF NOT EXISTS audit_status varchar(20) NOT NULL DEFAULT 'NOT_RUN',
  ADD COLUMN IF NOT EXISTS audit_round smallint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS audit_report jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'smart_capture_zones_audit_status_ck'
      AND conrelid = 'smart_capture_zones'::regclass
  ) THEN
    ALTER TABLE smart_capture_zones
      ADD CONSTRAINT smart_capture_zones_audit_status_ck
      CHECK (audit_status IN ('NOT_RUN','NEEDS_MORE','PASS'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'smart_capture_zones_audit_round_ck'
      AND conrelid = 'smart_capture_zones'::regclass
  ) THEN
    ALTER TABLE smart_capture_zones
      ADD CONSTRAINT smart_capture_zones_audit_round_ck
      CHECK (audit_round BETWEEN 0 AND 5);
  END IF;
END $$;

ALTER TABLE smart_capture_items
  ADD COLUMN IF NOT EXISTS content_sha256 char(64);

CREATE UNIQUE INDEX IF NOT EXISTS smart_capture_items_session_hash_uq
  ON smart_capture_items(tenant_id, session_id, content_sha256)
  WHERE content_sha256 IS NOT NULL;

CREATE TABLE IF NOT EXISTS smart_capture_spatial_tasks (
  task_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  session_id uuid NOT NULL,
  zone_id uuid NOT NULL,
  task_key varchar(80) NOT NULL,
  category varchar(32) NOT NULL CHECK (category IN (
    'OVERVIEW','BOUNDARY','CEILING','FLOOR','ACCESS','CAMERA','ASSET','INVENTORY','SAFETY','UTILITY','PROCESS','IRRIGATION'
  )),
  label_ar varchar(220) NOT NULL,
  instruction_ar varchar(800) NOT NULL,
  required boolean NOT NULL DEFAULT true,
  status varchar(24) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','UPLOAD_PENDING','CAPTURED')),
  storage_key varchar(500),
  content_type varchar(100),
  declared_size_bytes integer,
  stored_size_bytes integer,
  content_sha256 char(64),
  quality_status varchar(20) NOT NULL DEFAULT 'PENDING'
    CHECK (quality_status IN ('PENDING','ACCEPTED','REJECTED')),
  quality_score numeric(5,4)
    CHECK (quality_score IS NULL OR quality_score BETWEEN 0 AND 1),
  quality_reason text,
  captured_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT smart_capture_spatial_tasks_zone_fk
    FOREIGN KEY (tenant_id, zone_id)
    REFERENCES smart_capture_zones(tenant_id, zone_id)
    ON DELETE CASCADE,
  CONSTRAINT smart_capture_spatial_tasks_uq UNIQUE (tenant_id, zone_id, task_key),
  CONSTRAINT smart_capture_spatial_storage_key_ck CHECK (
    storage_key IS NULL OR (
      storage_key NOT LIKE '%..%' AND
      storage_key !~* '(https?://|data:|base64|rtsp://)'
    )
  )
);

CREATE INDEX IF NOT EXISTS smart_capture_spatial_tasks_session_idx
  ON smart_capture_spatial_tasks(tenant_id, session_id, zone_id, status);

ALTER TABLE smart_capture_spatial_tasks
  ADD COLUMN IF NOT EXISTS content_sha256 char(64),
  ADD COLUMN IF NOT EXISTS quality_status varchar(20) NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS quality_score numeric(5,4),
  ADD COLUMN IF NOT EXISTS quality_reason text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'smart_capture_spatial_tasks_quality_status_ck'
      AND conrelid = 'smart_capture_spatial_tasks'::regclass
  ) THEN
    ALTER TABLE smart_capture_spatial_tasks
      ADD CONSTRAINT smart_capture_spatial_tasks_quality_status_ck
      CHECK (quality_status IN ('PENDING','ACCEPTED','REJECTED'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'smart_capture_spatial_tasks_quality_score_ck'
      AND conrelid = 'smart_capture_spatial_tasks'::regclass
  ) THEN
    ALTER TABLE smart_capture_spatial_tasks
      ADD CONSTRAINT smart_capture_spatial_tasks_quality_score_ck
      CHECK (quality_score IS NULL OR quality_score BETWEEN 0 AND 1);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS smart_capture_spatial_tasks_session_hash_uq
  ON smart_capture_spatial_tasks(tenant_id, session_id, content_sha256)
  WHERE content_sha256 IS NOT NULL;

CREATE TABLE IF NOT EXISTS smart_capture_camera_findings (
  finding_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  session_id uuid NOT NULL,
  zone_id uuid,
  finding_type varchar(32) NOT NULL CHECK (finding_type IN (
    'VISIBLE_CAMERA','BLIND_SPOT','RECOMMENDED_CAMERA','LOW_CONFIDENCE_COVERAGE','ACCESS_RISK'
  )),
  label_ar varchar(300) NOT NULL,
  risk_level varchar(16) NOT NULL DEFAULT 'MEDIUM'
    CHECK (risk_level IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  confidence numeric(5,4) NOT NULL DEFAULT 0 CHECK (confidence BETWEEN 0 AND 1),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT smart_capture_camera_findings_session_fk
    FOREIGN KEY (tenant_id, session_id)
    REFERENCES smart_capture_sessions(tenant_id, session_id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS smart_capture_camera_findings_idx
  ON smart_capture_camera_findings(tenant_id, session_id, finding_type, risk_level);

COMMIT;
