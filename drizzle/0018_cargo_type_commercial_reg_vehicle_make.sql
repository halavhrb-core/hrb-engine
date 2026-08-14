-- 0018: columns the routed pages already collect or display but the schema never held.
--
-- The routed logistics pages were written against the unapplied MySQL generation,
-- which defined these columns. The applied PostgreSQL schema does not, so the
-- create forms silently discard what the user types and the tables render blanks.
-- Adding the columns is a recovery of intent already expressed in the UI, not a
-- new feature.
--
-- Every column is nullable. Existing rows carry no value for them and inventing
-- one would be fabrication; a null renders as an honest dash.

-- Cargo class. Material to carrier's liability cover: the policy prices and
-- excludes by cargo class, so a claim on a shipment of unknown class cannot be
-- assessed. Recorded at consignment creation, before cover is activated.
ALTER TABLE shipments ADD COLUMN IF NOT EXISTS cargo_type varchar(64);

COMMENT ON COLUMN shipments.cargo_type IS
  'Cargo class for carrier liability assessment. Insurers price and exclude by class; a claim cannot be assessed without it.';

-- Buyer commercial registration. Saudi e-invoicing requires the buyer''s
-- registration number on B2B invoices. It lives on tenants for the issuing
-- organisation, but the customer being invoiced needs its own.
ALTER TABLE customers ADD COLUMN IF NOT EXISTS commercial_reg_no varchar(20);

COMMENT ON COLUMN customers.commercial_reg_no IS
  'Buyer commercial registration, required on B2B invoices under Saudi e-invoicing rules.';

-- Manufacturer and colour. The add-vehicle form collects both today and throws
-- them away for want of a column.
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS make varchar(64);
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS color varchar(32);

-- A commercial registration is unique per issuing authority, but only within one
-- tenant's customer book: two separate organisations may legitimately both have
-- the same company as a customer. The uniqueness is therefore scoped, and the
-- partial predicate lets the many existing rows keep their nulls.
CREATE UNIQUE INDEX IF NOT EXISTS customers_tenant_commercial_reg_uniq
  ON customers (tenant_id, commercial_reg_no)
  WHERE commercial_reg_no IS NOT NULL;

-- Cargo class is filtered on when reviewing exposure by class within a tenant.
CREATE INDEX IF NOT EXISTS shipments_tenant_cargo_type_idx
  ON shipments (tenant_id, cargo_type)
  WHERE cargo_type IS NOT NULL;
