-- Run in the original database time zone. In 0015 created_at defaulted to
-- database-local now(), while Drizzle sent ISO UTC times for expiry and use.
-- Expire all outstanding pre-migration proofs: a timestamp without its offset
-- cannot establish a safe remaining lifetime. Keep the rows and attempt counts.
DO $otp$
DECLARE
  legacy_columns integer;
  migrated_columns integer;
BEGIN
  LOCK TABLE otp_codes IN ACCESS EXCLUSIVE MODE;
  SELECT count(*) FILTER (WHERE atttypid = 'timestamp'::regtype),
         count(*) FILTER (WHERE atttypid = 'timestamptz'::regtype)
    INTO legacy_columns, migrated_columns
    FROM pg_attribute
   WHERE attrelid = 'otp_codes'::regclass AND NOT attisdropped
     AND attname IN ('created_at', 'expires_at', 'used_at');

  IF migrated_columns = 3 THEN
    RETURN;
  END IF;
  IF legacy_columns <> 3 THEN
    RAISE EXCEPTION 'Unexpected otp_codes timestamp schema';
  END IF;

  ALTER TABLE otp_codes
    ALTER COLUMN created_at TYPE timestamptz USING created_at AT TIME ZONE current_setting('TimeZone'),
    ALTER COLUMN created_at SET DEFAULT now(),
    ALTER COLUMN expires_at TYPE timestamptz USING expires_at AT TIME ZONE 'UTC',
    ALTER COLUMN used_at TYPE timestamptz USING used_at AT TIME ZONE 'UTC';

  UPDATE otp_codes
     SET used = true, used_at = COALESCE(used_at, clock_timestamp())
   WHERE NOT used;
END
$otp$;
