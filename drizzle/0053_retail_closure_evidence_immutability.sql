-- 0053_retail_closure_evidence_immutability.sql
-- Database-level truth boundary for supermarket operational closure.
-- Additive only. No customer rows are seeded, deleted, or rewritten.

BEGIN;

-- Anything labelled OBSERVED must carry an evidence digest. Derived/review rows
-- remain available for analysis without being promoted to observed truth.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'retail_closure_observed_requires_evidence_ck'
      AND conrelid = 'retail_closure_observations'::regclass
  ) THEN
    ALTER TABLE retail_closure_observations
      ADD CONSTRAINT retail_closure_observed_requires_evidence_ck
      CHECK (truth_status <> 'OBSERVED' OR evidence_hash IS NOT NULL) NOT VALID;
  END IF;
END $$;
ALTER TABLE retail_closure_observations
  VALIDATE CONSTRAINT retail_closure_observed_requires_evidence_ck;

-- Child evidence is immutable once its parent closure has reached the verified
-- terminal state. This protects against a future router regression as well as
-- direct SQL writes through a privileged application connection.
CREATE OR REPLACE FUNCTION hrb_retail_closure_assert_parent_open()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_tenant_id varchar(64);
  v_closure_id uuid;
  v_status varchar(32);
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_tenant_id := OLD.tenant_id;
    v_closure_id := OLD.closure_id;
  ELSE
    v_tenant_id := NEW.tenant_id;
    v_closure_id := NEW.closure_id;
  END IF;

  SELECT status INTO v_status
  FROM retail_closure_sessions
  WHERE tenant_id = v_tenant_id AND closure_id = v_closure_id;

  IF v_status = 'CLOSED_VERIFIED' THEN
    RAISE EXCEPTION 'RETAIL_CLOSURE_CLOSED_IMMUTABLE'
      USING ERRCODE = '55000';
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION hrb_retail_closure_assert_session_mutable()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status = 'CLOSED_VERIFIED' THEN
    RAISE EXCEPTION 'RETAIL_CLOSURE_CLOSED_IMMUTABLE'
      USING ERRCODE = '55000';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  t text;
  trigger_name text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'retail_closure_sites',
    'retail_closure_zones',
    'retail_closure_tasks',
    'retail_closure_observations',
    'retail_closure_discrepancies',
    'retail_closure_connector_receipts'
  ]
  LOOP
    trigger_name := 'trg_' || t || '_parent_open';
    IF NOT EXISTS (
      SELECT 1 FROM pg_trigger
      WHERE tgname = trigger_name
        AND tgrelid = to_regclass(t)
        AND NOT tgisinternal
    ) THEN
      EXECUTE format(
        'CREATE TRIGGER %I BEFORE INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION hrb_retail_closure_assert_parent_open()',
        trigger_name, t
      );
    END IF;
  END LOOP;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'trg_retail_closure_sessions_immutable_after_close'
      AND tgrelid = 'retail_closure_sessions'::regclass
      AND NOT tgisinternal
  ) THEN
    CREATE TRIGGER trg_retail_closure_sessions_immutable_after_close
      BEFORE UPDATE OR DELETE ON retail_closure_sessions
      FOR EACH ROW EXECUTE FUNCTION hrb_retail_closure_assert_session_mutable();
  END IF;
END $$;

COMMIT;