BEGIN;
CREATE SCHEMA IF NOT EXISTS hrb_local;
REVOKE ALL ON SCHEMA hrb_local FROM PUBLIC;
CREATE TABLE IF NOT EXISTS hrb_local.business_records(
 tenant text NOT NULL REFERENCES public.tenants(id), kind text NOT NULL, key text NOT NULL,
 data jsonb NOT NULL CHECK(jsonb_typeof(data)='object'), changed timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(tenant, kind, key)
);
CREATE TABLE IF NOT EXISTS hrb_local.business_receipts(
 tenant text NOT NULL REFERENCES public.tenants(id), request_id text NOT NULL,
 actor integer NOT NULL REFERENCES public.users(id), capability text NOT NULL,
 input_sha256 text NOT NULL CHECK(input_sha256 ~ '^[a-f0-9]{64}$'),
 output_sha256 text NOT NULL CHECK(output_sha256 ~ '^[a-f0-9]{64}$'),
 outcome jsonb NOT NULL, created timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(tenant, request_id)
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['business_records','business_receipts'] LOOP
  EXECUTE format('ALTER TABLE hrb_local.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE hrb_local.%I FORCE ROW LEVEL SECURITY',t);
  IF NOT EXISTS(SELECT FROM pg_policy WHERE polname='business_scope' AND polrelid=('hrb_local.'||t)::regclass) THEN
   EXECUTE format('CREATE POLICY business_scope ON hrb_local.%I USING (tenant=current_setting(''hrb.local_tenant'',true)) WITH CHECK(tenant=current_setting(''hrb.local_tenant'',true))',t);
  END IF;
 END LOOP;
END $$;
COMMIT;
