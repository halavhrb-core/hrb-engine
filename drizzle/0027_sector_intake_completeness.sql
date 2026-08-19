-- HRB Sector Intake Completeness — PostgreSQL only, additive and tenant-bound.
-- These tables close the proven schema gaps for logistics evidence/cold-chain/events
-- and grocery/POS settlement intake. No external adapter, credential or seed data.

BEGIN;

CREATE TABLE IF NOT EXISTS trip_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  trip_id integer,
  shipment_id integer,
  event_type varchar(48) NOT NULL,
  event_code varchar(64),
  occurred_at bigint NOT NULL,
  latitude numeric(10,7),
  longitude numeric(10,7),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by integer,
  created_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  CONSTRAINT trip_events_type_chk CHECK (event_type IN ('CREATED','ASSIGNED','DEPARTED','ARRIVED','TEMPERATURE_ALERT','DELAY','DELIVERED','CANCELLED')),
  CONSTRAINT trip_events_coordinates_chk CHECK ((latitude IS NULL AND longitude IS NULL) OR (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180))
);
CREATE INDEX IF NOT EXISTS trip_events_tenant_trip_time_idx ON trip_events (tenant_id, trip_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS trip_events_tenant_shipment_time_idx ON trip_events (tenant_id, shipment_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS cold_chain_profiles (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  shipment_id integer NOT NULL,
  min_temperature_c numeric(5,2),
  max_temperature_c numeric(5,2),
  monitoring_required boolean NOT NULL DEFAULT false,
  sensor_reference varchar(128),
  profile_status varchar(24) NOT NULL DEFAULT 'ACTIVE',
  created_by integer,
  created_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  updated_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  CONSTRAINT cold_chain_temperature_range_chk CHECK (min_temperature_c IS NULL OR max_temperature_c IS NULL OR min_temperature_c <= max_temperature_c),
  CONSTRAINT cold_chain_status_chk CHECK (profile_status IN ('ACTIVE','SUSPENDED','CLOSED')),
  CONSTRAINT cold_chain_tenant_shipment_uq UNIQUE (tenant_id, shipment_id)
);
CREATE INDEX IF NOT EXISTS cold_chain_profiles_tenant_status_idx ON cold_chain_profiles (tenant_id, profile_status);

CREATE TABLE IF NOT EXISTS delivery_evidence (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  shipment_id integer NOT NULL,
  evidence_type varchar(32) NOT NULL,
  evidence_reference varchar(255) NOT NULL,
  content_sha256 char(64),
  captured_at bigint NOT NULL,
  captured_by integer,
  recipient_name varchar(255),
  recipient_otp_hash char(64),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  CONSTRAINT delivery_evidence_type_chk CHECK (evidence_type IN ('OTP','SIGNATURE','PHOTO','DOCUMENT','GPS')),
  CONSTRAINT delivery_evidence_tenant_ref_uq UNIQUE (tenant_id, evidence_reference)
);
CREATE INDEX IF NOT EXISTS delivery_evidence_tenant_shipment_idx ON delivery_evidence (tenant_id, shipment_id, captured_at DESC);

CREATE TABLE IF NOT EXISTS payments (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  customer_id integer,
  invoice_id integer,
  sales_order_id integer,
  external_id varchar(128) NOT NULL,
  amount numeric(14,2) NOT NULL,
  currency char(3) NOT NULL DEFAULT 'SAR',
  payment_method varchar(32) NOT NULL,
  payment_status varchar(24) NOT NULL DEFAULT 'PENDING',
  paid_at bigint,
  reference_number varchar(128),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by integer,
  created_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  updated_at bigint NOT NULL DEFAULT (extract(epoch FROM clock_timestamp()) * 1000)::bigint,
  CONSTRAINT payments_amount_chk CHECK (amount >= 0),
  CONSTRAINT payments_status_chk CHECK (payment_status IN ('PENDING','AUTHORIZED','PAID','FAILED','REFUNDED','VOIDED')),
  CONSTRAINT payments_tenant_external_uq UNIQUE (tenant_id, external_id)
);
CREATE INDEX IF NOT EXISTS payments_tenant_status_idx ON payments (tenant_id, payment_status, created_at DESC);
CREATE INDEX IF NOT EXISTS payments_tenant_invoice_idx ON payments (tenant_id, invoice_id);

COMMIT;
