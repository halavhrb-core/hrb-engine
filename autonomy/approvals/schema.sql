BEGIN;
CREATE SCHEMA hrb_decision;
REVOKE ALL ON SCHEMA hrb_decision FROM PUBLIC;
SET LOCAL search_path=hrb_decision,pg_catalog;
-- Provisioned by the administrator. One verified PostgreSQL identity per principal.
CREATE TABLE member (
 tenant text NOT NULL, principal name NOT NULL, role text NOT NULL CHECK(role IN ('owner','approver')),
 active boolean NOT NULL DEFAULT true, PRIMARY KEY(tenant,principal)
);
CREATE TABLE budget (
 tenant text PRIMARY KEY, ceiling bigint NOT NULL CHECK(ceiling>=0),
 used bigint NOT NULL DEFAULT 0 CHECK(used BETWEEN 0 AND ceiling)
);
CREATE TABLE proposal (
 tenant text NOT NULL, id text NOT NULL, maker name NOT NULL CHECK(maker=session_user),
 payload text NOT NULL, digest text NOT NULL CHECK(digest=encode(sha256(convert_to(payload,'UTF8')),'hex')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant,id), UNIQUE(tenant,id,maker,digest), FOREIGN KEY(tenant,maker) REFERENCES member(tenant,principal)
);
CREATE TABLE decision (
 tenant text NOT NULL,id text NOT NULL,maker name NOT NULL,reviewer name NOT NULL CHECK(reviewer=session_user AND maker<>reviewer),
 digest text NOT NULL, source text NOT NULL, capability int NOT NULL CHECK(capability IN (18,19,21,28)),
 cost bigint NOT NULL CHECK(cost>=0), currency text NOT NULL DEFAULT 'SAR' CHECK(currency='SAR'),
 impact jsonb NOT NULL, approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(tenant,id), UNIQUE(tenant,capability,source),
 FOREIGN KEY(tenant,id,maker,digest) REFERENCES proposal(tenant,id,maker,digest),FOREIGN KEY(tenant,reviewer) REFERENCES member(tenant,principal)
);
CREATE TABLE payroll (
 tenant text NOT NULL,id text NOT NULL,employee text NOT NULL,period text NOT NULL,
 base bigint NOT NULL, gross bigint NOT NULL,withheld bigint NOT NULL,net bigint NOT NULL,
 PRIMARY KEY(tenant,period,employee), UNIQUE(tenant,id,employee),
 FOREIGN KEY(tenant,id) REFERENCES decision(tenant,id),
 CHECK(gross>=base AND base>=0 AND withheld>=0 AND gross=net+withheld AND net>=0)
);
CREATE TABLE journal (
 tenant text NOT NULL,id text NOT NULL,employee text NOT NULL,account text NOT NULL,
 debit bigint NOT NULL CHECK(debit>=0), credit bigint NOT NULL CHECK(credit>=0),
 PRIMARY KEY(tenant,id,employee,account), CHECK((debit>0)<>(credit>0)),
 FOREIGN KEY(tenant,id,employee) REFERENCES payroll(tenant,id,employee)
);
CREATE TABLE stock(tenant text NOT NULL,sku text NOT NULL,qty bigint NOT NULL CHECK(qty>=0), PRIMARY KEY(tenant,sku));
CREATE TABLE movement(
 tenant text NOT NULL,id text NOT NULL,sku text NOT NULL,before_qty bigint NOT NULL,
 delta bigint NOT NULL,after_qty bigint NOT NULL,variance bigint NOT NULL,
 explanation text GENERATED ALWAYS AS (CASE WHEN delta>0 THEN 'FINISHED_GOODS'
  WHEN variance>0 THEN 'ISSUED_ABOVE_RECIPE' WHEN variance<0 THEN 'ISSUED_BELOW_RECIPE'
  ELSE 'AS_PLANNED' END) STORED,
 PRIMARY KEY(tenant,id,sku),FOREIGN KEY(tenant,id) REFERENCES decision(tenant,id),
 FOREIGN KEY(tenant,sku) REFERENCES stock(tenant,sku),
 CHECK(before_qty+delta=after_qty AND before_qty>=0 AND after_qty>=0)
);
CREATE TABLE schedule (
 tenant text NOT NULL,id text NOT NULL,project text NOT NULL,task text NOT NULL,plan jsonb NOT NULL,
 PRIMARY KEY(tenant,project,task),FOREIGN KEY(tenant,id) REFERENCES decision(tenant,id)
);
CREATE TABLE bid (
 tenant text NOT NULL,id text NOT NULL,document text NOT NULL,supplier text NOT NULL,source text NOT NULL,
 issued date NOT NULL,amount bigint NOT NULL CHECK(amount>0),selected boolean NOT NULL,
 PRIMARY KEY(tenant,document), UNIQUE(tenant,id,supplier),FOREIGN KEY(tenant,id) REFERENCES decision(tenant,id)
);
CREATE UNIQUE INDEX winner ON bid(tenant,id) WHERE selected;
-- No grants to PUBLIC. Application service principals get only the columns and actions required.
DO $$ DECLARE tab text; BEGIN
 FOREACH tab IN ARRAY ARRAY['proposal','decision','budget','payroll','journal','stock','movement','schedule','bid'] LOOP
   EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',tab);
   EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',tab);
   EXECUTE format('CREATE POLICY tenant_scope ON %I USING (tenant=current_setting(''hrb.approval_tenant'',true) AND EXISTS
    (SELECT FROM hrb_decision.member m WHERE m.tenant=current_setting(''hrb.approval_tenant'',true)
     AND m.principal=session_user AND m.active))',tab);
 END LOOP;
END $$;
COMMIT;
