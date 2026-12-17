-- After autonomy/publish/install.sql. No credentials are stored in these tables.
BEGIN;
CREATE SCHEMA IF NOT EXISTS hrb_dialog;
REVOKE ALL ON SCHEMA hrb_dialog FROM PUBLIC;
CREATE TABLE IF NOT EXISTS hrb_dialog.turns (
 tenant text NOT NULL, actor text NOT NULL, session_id text NOT NULL, request_id text NOT NULL,
 seq bigint GENERATED ALWAYS AS IDENTITY, execution_id uuid NOT NULL UNIQUE,
 messages jsonb NOT NULL CHECK(jsonb_typeof(messages)='array' AND jsonb_array_length(messages)=2),
 receipt jsonb NOT NULL CHECK(receipt->>'status'='SUCCEEDED' AND receipt->>'final'='true'),
 evidence text NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant,request_id), FOREIGN KEY(tenant,request_id) REFERENCES hrb_publish.deliveries(tenant,id)
);
CREATE INDEX IF NOT EXISTS dialog_session_idx ON hrb_dialog.turns(tenant,actor,session_id,seq);
CREATE TABLE IF NOT EXISTS hrb_dialog.attempts (
 tenant text NOT NULL, actor text NOT NULL, request_id text NOT NULL, attempt integer NOT NULL CHECK(attempt BETWEEN 1 AND 3),
 audit_event jsonb NOT NULL, observed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant,request_id,attempt), FOREIGN KEY(tenant,request_id) REFERENCES hrb_publish.deliveries(tenant,id)
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['turns','attempts'] LOOP
  EXECUTE format('ALTER TABLE hrb_dialog.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE hrb_dialog.%I FORCE ROW LEVEL SECURITY',t);
  IF NOT EXISTS(SELECT FROM pg_policy WHERE polname='dialog_scope' AND polrelid=('hrb_dialog.'||t)::regclass) THEN
   EXECUTE format('CREATE POLICY dialog_scope ON hrb_dialog.%I USING
    (tenant=current_setting(''hrb.local_tenant'',true) AND actor=current_setting(''hrb.dialog_actor'',true))
    WITH CHECK (tenant=current_setting(''hrb.local_tenant'',true) AND actor=current_setting(''hrb.dialog_actor'',true))',t);
  END IF;
 END LOOP;
END $$;
COMMIT;
