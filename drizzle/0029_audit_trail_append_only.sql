-- HRB audit evidence hardening.
-- PostgreSQL only; additive/idempotent; no data rewrite.
-- Prevents UPDATE/DELETE of audit evidence prospectively. Historical rows are not
-- backfilled or modified: missing history must stay visible as missing evidence.

BEGIN;

CREATE OR REPLACE FUNCTION hrb_reject_audit_trail_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_trail is append-only; % is not permitted', TG_OP
    USING ERRCODE = '55000';
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger
    WHERE tgname = 'audit_trail_append_only_guard'
      AND tgrelid = 'audit_trail'::regclass
      AND NOT tgisinternal
  ) THEN
    CREATE TRIGGER audit_trail_append_only_guard
      BEFORE UPDATE OR DELETE ON audit_trail
      FOR EACH ROW
      EXECUTE FUNCTION hrb_reject_audit_trail_mutation();
  END IF;
END;
$$;

COMMIT;
