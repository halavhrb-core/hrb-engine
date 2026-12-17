BEGIN;
CREATE SCHEMA IF NOT EXISTS hrb_finance;
CREATE TABLE IF NOT EXISTS hrb_finance.local_register(
  tenant text NOT NULL,
  id text NOT NULL,
  doc jsonb NOT NULL CHECK (doc->>'status' IN ('PENDING','APPROVED','REVERSED')),
  PRIMARY KEY(tenant,id),
  CHECK ((doc->'request'->>'tenant') IS NOT DISTINCT FROM tenant),
  CHECK ((doc->'request'->>'id') IS NOT DISTINCT FROM id)
);
CREATE INDEX IF NOT EXISTS local_asset_idx ON hrb_finance.local_register
  (tenant,(doc->'result'->>'asset'),((doc->>'sequence')::int)) WHERE doc->>'status'='APPROVED';
ALTER TABLE hrb_finance.local_register ENABLE ROW LEVEL SECURITY;
ALTER TABLE hrb_finance.local_register FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS finance_scope ON hrb_finance.local_register;
CREATE POLICY finance_scope ON hrb_finance.local_register
  USING (tenant=current_setting('hrb.financial_tenant',true))
  WITH CHECK (tenant=current_setting('hrb.financial_tenant',true));
COMMIT;
