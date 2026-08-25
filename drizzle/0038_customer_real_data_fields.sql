-- 0038: Persist the customer fields already accepted by the canonical API.
--
-- These fields are limited to operational B2B/B2C, credit and invoicing needs.
-- No national identity field is added: PDPL data minimization requires a stated
-- purpose before collecting additional personal identifiers.

BEGIN;

ALTER TABLE customers ALTER COLUMN name TYPE varchar(255);
ALTER TABLE customers ALTER COLUMN city TYPE varchar(100);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS vat_number varchar(20);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS contact_name varchar(255);
ALTER TABLE customers ADD COLUMN IF NOT EXISTS address text;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS credit_limit numeric(14,2) NOT NULL DEFAULT 0;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS payment_terms_days integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customers_credit_limit_ck') THEN
    ALTER TABLE customers
      ADD CONSTRAINT customers_credit_limit_ck CHECK (credit_limit >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customers_payment_terms_days_ck') THEN
    ALTER TABLE customers
      ADD CONSTRAINT customers_payment_terms_days_ck
      CHECK (payment_terms_days BETWEEN 0 AND 3650);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customers_vat_number_nonblank_ck') THEN
    ALTER TABLE customers
      ADD CONSTRAINT customers_vat_number_nonblank_ck
      CHECK (vat_number IS NULL OR btrim(vat_number) <> '');
  END IF;
END
$$;

COMMIT;
