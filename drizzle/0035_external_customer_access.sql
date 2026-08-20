-- External customer / beneficiary portal access.
-- Additive and fail-closed: a signed-in user sees no customer data until a tenant
-- administrator explicitly links that user to one customer record.

BEGIN;

CREATE TABLE IF NOT EXISTS external_customer_access (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  customer_id integer NOT NULL,
  user_id integer NOT NULL,
  access_state varchar(16) NOT NULL DEFAULT 'ACTIVE',
  granted_by integer NOT NULL,
  granted_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  revoked_by integer,
  revoked_at bigint,
  created_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  updated_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  CONSTRAINT external_customer_access_state_chk CHECK (access_state IN ('ACTIVE','SUSPENDED','REVOKED')),
  CONSTRAINT external_customer_access_customer_fk FOREIGN KEY (customer_id)
    REFERENCES customers (id) ON DELETE RESTRICT,
  CONSTRAINT external_customer_access_user_fk FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT external_customer_access_unique_assignment UNIQUE (tenant_id, customer_id, user_id)
);

CREATE INDEX IF NOT EXISTS external_customer_access_active_user_idx
  ON external_customer_access (tenant_id, user_id, customer_id)
  WHERE access_state = 'ACTIVE';

COMMIT;
