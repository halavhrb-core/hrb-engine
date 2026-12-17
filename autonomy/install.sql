-- Apply in the designated PostgreSQL database after operation-guard.sql.
-- The operator owns inputs. The worker only reads them and owns the queue.
BEGIN;
CREATE SCHEMA IF NOT EXISTS hrb_local;
REVOKE ALL ON SCHEMA hrb_local FROM PUBLIC;
CREATE TABLE IF NOT EXISTS hrb_local.approved (
 tenant text NOT NULL, day date NOT NULL, agent text NOT NULL, payload text NOT NULL,
 digest text NOT NULL CHECK (digest=encode(sha256(convert_to(payload,'UTF8')),'hex')),
 reviewer text NOT NULL CHECK(length(trim(reviewer))>0), expires timestamptz NOT NULL,
 synthetic boolean NOT NULL, revoked boolean NOT NULL DEFAULT false,
 PRIMARY KEY(tenant,day,agent)
);
CREATE TABLE IF NOT EXISTS hrb_local.requests (
 tenant text NOT NULL, request_id text NOT NULL, agent text NOT NULL, digest text NOT NULL,
 payload text NOT NULL, result jsonb, state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','succeeded','dead')),
 attempts int NOT NULL DEFAULT 0, error_class text, created timestamptz DEFAULT now(),
 PRIMARY KEY(tenant,request_id), CHECK((state='succeeded') = (result IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS hrb_pending ON hrb_local.requests(tenant,created) WHERE state='pending';
CREATE TABLE IF NOT EXISTS hrb_local.daily (
 tenant text NOT NULL, day date NOT NULL, build text NOT NULL, ids jsonb NOT NULL,
 PRIMARY KEY(tenant,day), CHECK(jsonb_array_length(ids)=29)
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['approved','requests','daily'] LOOP
 EXECUTE format('ALTER TABLE hrb_local.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE hrb_local.%I FORCE ROW LEVEL SECURITY',t);
 IF NOT EXISTS(SELECT FROM pg_policy WHERE polname='scope' AND polrelid=('hrb_local.'||t)::regclass) THEN
 EXECUTE format('CREATE POLICY scope ON hrb_local.%I USING (tenant=current_setting(''hrb.local_tenant'',true)) WITH CHECK(tenant=current_setting(''hrb.local_tenant'',true))',t);
 END IF;
 END LOOP;
END $$;
COMMIT;
