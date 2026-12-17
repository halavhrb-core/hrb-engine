BEGIN;
CREATE SCHEMA IF NOT EXISTS hrb_documents;
REVOKE ALL ON SCHEMA hrb_documents FROM PUBLIC;

-- Only the trusted operator enrolls source material and trip/device bindings.
CREATE TABLE IF NOT EXISTS hrb_documents.source (
  tenant text NOT NULL, source_id text NOT NULL, sha256 text NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  supplier text NOT NULL, active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (tenant, source_id)
);
CREATE TABLE IF NOT EXISTS hrb_documents.invoice (
  tenant text NOT NULL, source_id text NOT NULL, digest text NOT NULL, supplier text NOT NULL,
  number text NOT NULL, evidence jsonb NOT NULL, captured_by text NOT NULL,
  captured_at timestamptz NOT NULL DEFAULT now(), reviewed_by text, reviewed_at timestamptz,
  proposal jsonb, status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','REJECTED','PROPOSED')),
  PRIMARY KEY (tenant,digest), UNIQUE (tenant,supplier,number),
  FOREIGN KEY (tenant,source_id) REFERENCES hrb_documents.source(tenant,source_id),
  CHECK (captured_by IS DISTINCT FROM reviewed_by),
  CHECK ((status='PROPOSED') = (proposal IS NOT NULL)),
  CHECK ((status='PENDING') = (reviewed_by IS NULL))
);
CREATE TABLE IF NOT EXISTS hrb_documents.assignment (
  tenant text NOT NULL, device text NOT NULL, vehicle text NOT NULL, trip text NOT NULL,
  valid_from timestamptz NOT NULL, valid_until timestamptz NOT NULL CHECK(valid_until > valid_from),
  speed_limit integer NOT NULL CHECK(speed_limit BETWEEN 1 AND 240),
  key_id text NOT NULL, active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (tenant,device,trip)
);
CREATE TABLE IF NOT EXISTS hrb_documents.telemetry (
  tenant text NOT NULL, device text NOT NULL, trip text NOT NULL, event_id text NOT NULL,
  digest text NOT NULL, receipt jsonb NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant,device,event_id),
  FOREIGN KEY (tenant,device,trip) REFERENCES hrb_documents.assignment(tenant,device,trip)
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['source','invoice','assignment','telemetry'] LOOP
   EXECUTE format('ALTER TABLE hrb_documents.%I ENABLE ROW LEVEL SECURITY',t);
   EXECUTE format('ALTER TABLE hrb_documents.%I FORCE ROW LEVEL SECURITY',t);
   IF NOT EXISTS (SELECT FROM pg_policy WHERE polname='tenant_scope'
       AND polrelid=('hrb_documents.'||t)::regclass) THEN
     EXECUTE format('CREATE POLICY tenant_scope ON hrb_documents.%I USING (tenant=current_setting(''hrb.local_tenant'',true)) WITH CHECK (tenant=current_setting(''hrb.local_tenant'',true))',t);
   END IF;
 END LOOP;
END $$;
COMMIT;
