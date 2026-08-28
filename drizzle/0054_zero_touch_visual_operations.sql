-- 0054_zero_touch_visual_operations.sql
-- Metadata-only visual operations. Camera media remains on the lawful site NVR.
-- No biometric templates, faces, plates, audio, credentials or media URLs are stored.
BEGIN;

CREATE TABLE IF NOT EXISTS retail_visual_events (
  event_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  closure_id uuid NOT NULL,
  site_id uuid NOT NULL,
  zone_id uuid,
  event_key char(64) NOT NULL,
  event_type varchar(32) NOT NULL CHECK (event_type IN (
    'ITEM_EXIT','SHELF_SNAPSHOT','RECEIVING_MOVEMENT','ZONE_PRESENCE','ACCESS_EVENT','POS_SALE','INVENTORY_MOVEMENT'
  )),
  sku_ref varchar(160),
  quantity numeric(20,6),
  confidence numeric(5,4) NOT NULL CHECK (confidence BETWEEN 0 AND 1),
  occurred_at timestamptz NOT NULL,
  source_evidence_hash char(64) NOT NULL,
  pos_evidence_hash char(64),
  inventory_evidence_hash char(64),
  subject_ref_hash char(64),
  correlation_status varchar(32) NOT NULL CHECK (correlation_status IN (
    'MATCHED','UNMATCHED_POS','UNMATCHED_INVENTORY','OBSCURED','PENDING_QUORUM','REVIEW_REQUIRED'
  )),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_visual_events_uq UNIQUE (tenant_id,event_key),
  CONSTRAINT retail_visual_events_tenant_event_uq UNIQUE (tenant_id,event_id),
  CONSTRAINT retail_visual_events_session_fk FOREIGN KEY (tenant_id,closure_id)
    REFERENCES retail_closure_sessions(tenant_id,closure_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_visual_events_site_fk FOREIGN KEY (tenant_id,closure_id,site_id)
    REFERENCES retail_closure_sites(tenant_id,closure_id,site_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_visual_events_zone_fk FOREIGN KEY (tenant_id,closure_id,site_id,zone_id)
    REFERENCES retail_closure_zones(tenant_id,closure_id,site_id,zone_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_visual_no_media_ck CHECK (
    event_key !~* '(https?://|data:|base64|rtsp://)' AND
    coalesce(sku_ref,'') !~* '(https?://|data:|base64|rtsp://)'
  )
);
CREATE INDEX IF NOT EXISTS retail_visual_events_match_idx
  ON retail_visual_events(tenant_id,closure_id,site_id,occurred_at DESC,correlation_status);

CREATE TABLE IF NOT EXISTS retail_visual_capture_requests (
  request_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  closure_id uuid NOT NULL,
  site_id uuid NOT NULL,
  zone_id uuid,
  trigger_event_id uuid,
  request_key char(64) NOT NULL,
  purpose varchar(32) NOT NULL CHECK (purpose IN (
    'OBSCURED_STOCK','UNMATCHED_ITEM_EXIT','SHELF_COUNT','RECEIVING_CHECK','ATTENDANCE_QUORUM'
  )),
  angle varchar(16) NOT NULL CHECK (angle IN ('FRONT','LEFT','RIGHT','TOP','BOTTOM','WIDE')),
  duration_seconds integer NOT NULL CHECK (duration_seconds IN (5,20,60)),
  instruction_ar varchar(500) NOT NULL,
  status varchar(24) NOT NULL DEFAULT 'AUTO_ISSUED' CHECK (status IN (
    'AUTO_ISSUED','DELIVERED','EVIDENCE_RECEIVED','VERIFIED','EXPIRED','BLOCKED'
  )),
  evidence_hash char(64),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CONSTRAINT retail_visual_capture_requests_uq UNIQUE (tenant_id,request_key),
  CONSTRAINT retail_visual_capture_session_fk FOREIGN KEY (tenant_id,closure_id)
    REFERENCES retail_closure_sessions(tenant_id,closure_id) ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT retail_visual_capture_event_fk FOREIGN KEY (tenant_id,trigger_event_id)
    REFERENCES retail_visual_events(tenant_id,event_id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS retail_visual_capture_queue_idx
  ON retail_visual_capture_requests(tenant_id,closure_id,site_id,status,expires_at);

CREATE TABLE IF NOT EXISTS retail_owner_visual_alerts (
  alert_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  closure_id uuid NOT NULL,
  site_id uuid NOT NULL,
  event_id uuid NOT NULL,
  alert_key char(64) NOT NULL,
  code varchar(40) NOT NULL CHECK (code IN (
    'ITEM_EXIT_WITHOUT_POS','POS_WITHOUT_ITEM_EXIT','STOCK_MOVEMENT_UNMATCHED','CAMERA_ZONE_OBSCURED','ATTENDANCE_SOURCE_CONFLICT'
  )),
  severity varchar(16) NOT NULL CHECK (severity IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  owner_only boolean NOT NULL DEFAULT true CHECK (owner_only),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  status varchar(24) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','CORRELATED','RESOLVED','DISMISSED_WITH_EVIDENCE')),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  CONSTRAINT retail_owner_visual_alerts_uq UNIQUE (tenant_id,alert_key),
  CONSTRAINT retail_owner_visual_event_fk FOREIGN KEY (tenant_id,event_id)
    REFERENCES retail_visual_events(tenant_id,event_id) ON UPDATE RESTRICT ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS retail_owner_visual_alerts_idx
  ON retail_owner_visual_alerts(tenant_id,status,severity,created_at DESC);

CREATE TABLE IF NOT EXISTS retail_attendance_quorum (
  decision_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  site_id uuid NOT NULL,
  subject_ref_hash char(64) NOT NULL,
  work_date date NOT NULL,
  source_classes jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(source_classes)='array'),
  source_count integer NOT NULL DEFAULT 0 CHECK (source_count BETWEEN 0 AND 8),
  decision varchar(24) NOT NULL CHECK (decision IN ('PENDING_QUORUM','PRESENT','ABSENT_REVIEW','SOURCE_CONFLICT')),
  evidence_digest char(64) NOT NULL,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retail_attendance_quorum_uq UNIQUE (tenant_id,site_id,subject_ref_hash,work_date),
  CONSTRAINT retail_attendance_no_single_source_ck CHECK (decision <> 'PRESENT' OR source_count >= 2)
);

COMMIT;
