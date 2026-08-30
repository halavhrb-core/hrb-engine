-- 0056: Tenant-scoped loyalty program and append-only points ledger.
--
-- Additive only. This ledger does not post accounting entries, alter invoices,
-- charge a payment method or call any external provider. Subject references are
-- opaque HRB identifiers; no names, phone numbers or identity numbers belong in
-- these tables.

BEGIN;

CREATE TABLE IF NOT EXISTS loyalty_programs (
  tenant_id varchar(64) PRIMARY KEY,
  status varchar(16) NOT NULL DEFAULT 'PAUSED',
  minor_units_per_point integer NOT NULL DEFAULT 100,
  multiplier_bps integer NOT NULL DEFAULT 10000,
  max_points_per_event integer,
  silver_threshold bigint NOT NULL DEFAULT 1000,
  gold_threshold bigint NOT NULL DEFAULT 5000,
  vip_threshold bigint NOT NULL DEFAULT 15000,
  updated_by integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT loyalty_programs_status_ck CHECK (status IN ('ACTIVE', 'PAUSED')),
  CONSTRAINT loyalty_programs_rate_ck CHECK (minor_units_per_point BETWEEN 1 AND 1000000000),
  CONSTRAINT loyalty_programs_multiplier_ck CHECK (multiplier_bps BETWEEN 0 AND 100000),
  CONSTRAINT loyalty_programs_cap_ck CHECK (max_points_per_event IS NULL OR max_points_per_event >= 0),
  CONSTRAINT loyalty_programs_tiers_ck CHECK (
    silver_threshold >= 0
    AND gold_threshold > silver_threshold
    AND vip_threshold > gold_threshold
  )
);

CREATE TABLE IF NOT EXISTS loyalty_accounts (
  account_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  subject_type varchar(24) NOT NULL,
  subject_ref varchar(128) NOT NULL,
  status varchar(16) NOT NULL DEFAULT 'ACTIVE',
  available_points bigint NOT NULL DEFAULT 0,
  lifetime_earned bigint NOT NULL DEFAULT 0,
  tier varchar(16) NOT NULL DEFAULT 'STANDARD',
  created_by integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT loyalty_accounts_subject_type_ck CHECK (subject_type IN ('CUSTOMER', 'EMPLOYEE', 'PARTNER', 'INDIVIDUAL')),
  CONSTRAINT loyalty_accounts_subject_ref_ck CHECK (subject_ref ~ '^[A-Za-z0-9._:-]{1,128}$'),
  CONSTRAINT loyalty_accounts_status_ck CHECK (status IN ('ACTIVE', 'SUSPENDED', 'CLOSED')),
  CONSTRAINT loyalty_accounts_points_ck CHECK (available_points >= 0 AND lifetime_earned >= 0),
  CONSTRAINT loyalty_accounts_tier_ck CHECK (tier IN ('STANDARD', 'SILVER', 'GOLD', 'VIP')),
  CONSTRAINT loyalty_accounts_tenant_subject_uq UNIQUE (tenant_id, subject_type, subject_ref),
  CONSTRAINT loyalty_accounts_account_tenant_uq UNIQUE (account_id, tenant_id)
);

CREATE INDEX IF NOT EXISTS loyalty_accounts_tenant_tier_idx
  ON loyalty_accounts (tenant_id, tier, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS loyalty_ledger (
  ledger_id uuid PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  account_id uuid NOT NULL,
  event_type varchar(16) NOT NULL,
  delta_points bigint NOT NULL,
  balance_after bigint NOT NULL,
  source_ref varchar(128) NOT NULL,
  idempotency_key char(64) NOT NULL,
  occurred_by integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT loyalty_ledger_account_fk
    FOREIGN KEY (account_id, tenant_id)
    REFERENCES loyalty_accounts(account_id, tenant_id)
    ON DELETE RESTRICT,
  CONSTRAINT loyalty_ledger_event_ck CHECK (event_type IN ('EARN', 'REDEEM', 'ADJUST', 'EXPIRE', 'REVERSAL')),
  CONSTRAINT loyalty_ledger_delta_ck CHECK (delta_points <> 0),
  CONSTRAINT loyalty_ledger_balance_ck CHECK (balance_after >= 0),
  CONSTRAINT loyalty_ledger_source_ref_ck CHECK (source_ref ~ '^[A-Za-z0-9._:-]{1,128}$'),
  CONSTRAINT loyalty_ledger_tenant_idempotency_uq UNIQUE (tenant_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS loyalty_ledger_account_time_idx
  ON loyalty_ledger (tenant_id, account_id, created_at DESC);

-- Ledger rows are accounting-style evidence for points and are never updated or
-- deleted. Corrections are new ADJUST/REVERSAL entries.
CREATE OR REPLACE FUNCTION prevent_loyalty_ledger_mutation()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'loyalty_ledger is append-only';
END;
$$ LANGUAGE plpgsql;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger
    WHERE tgname = 'loyalty_ledger_no_update'
      AND tgrelid = 'loyalty_ledger'::regclass
      AND NOT tgisinternal
  ) THEN
    CREATE TRIGGER loyalty_ledger_no_update
    BEFORE UPDATE OR DELETE ON loyalty_ledger
    FOR EACH ROW EXECUTE FUNCTION prevent_loyalty_ledger_mutation();
  END IF;
END $$;

COMMIT;
