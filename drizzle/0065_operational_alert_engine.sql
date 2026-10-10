BEGIN;

CREATE TABLE IF NOT EXISTS tenant_operational_alerts (
  alert_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  branch_id integer,
  alert_type varchar(64) NOT NULL,
  severity varchar(16) NOT NULL,
  state varchar(24) NOT NULL DEFAULT 'OPEN',
  dedupe_key varchar(255) NOT NULL,
  title varchar(220) NOT NULL,
  detail text NOT NULL,
  source_type varchar(64) NOT NULL,
  source_ref varchar(160),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  observed_at timestamptz NOT NULL DEFAULT now(),
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  acknowledged_by integer,
  acknowledged_at timestamptz,
  resolved_by integer,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tenant_operational_alerts_type_ck
    CHECK (alert_type IN (
      'DEVICE_OFFLINE',
      'CAMERA_OFFLINE',
      'LOW_STOCK',
      'TASK_OVERDUE',
      'ATTENDANCE_ISSUE',
      'SITE_SCAN_INCOMPLETE'
    )),
  CONSTRAINT tenant_operational_alerts_severity_ck
    CHECK (severity IN ('CRITICAL','HIGH','MEDIUM','LOW')),
  CONSTRAINT tenant_operational_alerts_state_ck
    CHECK (state IN ('OPEN','ACKNOWLEDGED','RESOLVED')),
  CONSTRAINT tenant_operational_alerts_tenant_key_uq
    UNIQUE (tenant_id, dedupe_key),
  CONSTRAINT tenant_operational_alerts_branch_fk
    FOREIGN KEY (tenant_id, branch_id)
    REFERENCES branches(tenant_id, id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS tenant_operational_alerts_tenant_state_idx
  ON tenant_operational_alerts(tenant_id, state, severity, last_seen_at DESC);

CREATE INDEX IF NOT EXISTS tenant_operational_alerts_tenant_branch_idx
  ON tenant_operational_alerts(tenant_id, branch_id, state)
  WHERE branch_id IS NOT NULL;

COMMIT;
