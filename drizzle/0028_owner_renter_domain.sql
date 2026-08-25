BEGIN;

-- Additive Owner/Renter domain. HRB stores only hashed identity/contract
-- references; it does not replace Ejar certification or store plaintext Saudi IDs.
CREATE TABLE IF NOT EXISTS real_estate_parties (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  party_role varchar(16) NOT NULL CHECK (party_role IN ('OWNER', 'RENTER')),
  party_type varchar(16) NOT NULL CHECK (party_type IN ('INDIVIDUAL', 'ORGANIZATION')),
  display_name varchar(200) NOT NULL CHECK (btrim(display_name) <> ''),
  identity_ref_hash char(64) NOT NULL CHECK (identity_ref_hash ~ '^[0-9a-f]{64}$'),
  identity_last4 char(4) CHECK (identity_last4 ~ '^[0-9]{4}$'),
  mobile_last4 char(4) CHECK (mobile_last4 ~ '^[0-9]{4}$'),
  verification_source varchar(24) NOT NULL DEFAULT 'MANUAL_REVIEW'
    CHECK (verification_source IN ('EJAR', 'BUSINESS_PLATFORM', 'MANUAL_REVIEW')),
  verification_status varchar(16) NOT NULL DEFAULT 'PENDING'
    CHECK (verification_status IN ('PENDING', 'VERIFIED', 'REJECTED', 'SUSPENDED')),
  verification_evidence_hash char(64)
    CHECK (verification_evidence_hash ~ '^[0-9a-f]{64} varchar(16) NOT NULL DEFAULT 'ACTIVE'
    CHECK (record_status IN ('ACTIVE', 'ARCHIVED', 'DUPLICATE')),
  duplicate_of_id bigint,
  archived_at timestamptz,
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT real_estate_parties_tenant_id_id_uq UNIQUE (tenant_id, id),
  CONSTRAINT real_estate_parties_tenant_identity_role_uq
    UNIQUE (tenant_id, party_role, identity_ref_hash),
  CONSTRAINT real_estate_parties_verification_ck CHECK (
    (verification_status = 'VERIFIED' AND verification_evidence_hash IS NOT NULL AND verified_by IS NOT NULL AND verified_at IS NOT NULL)
    OR (verification_status <> 'VERIFIED')
  ),
  CONSTRAINT real_estate_parties_archive_ck CHECK (
    (record_status = 'ACTIVE' AND archived_at IS NULL AND duplicate_of_id IS NULL)
    OR (record_status = 'ARCHIVED' AND archived_at IS NOT NULL AND duplicate_of_id IS NULL)
    OR (record_status = 'DUPLICATE' AND archived_at IS NOT NULL AND duplicate_of_id IS NOT NULL)
  ),
  CONSTRAINT real_estate_parties_duplicate_fk
    FOREIGN KEY (tenant_id, duplicate_of_id)
    REFERENCES real_estate_parties (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS real_estate_properties (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  property_ref varchar(64) NOT NULL CHECK (btrim(property_ref) <> ''),
  name varchar(200) NOT NULL CHECK (btrim(name) <> ''),
  city varchar(100) NOT NULL,
  district varchar(120),
  national_address_short_code varchar(16),
  usage_type varchar(24) NOT NULL CHECK (usage_type IN ('RESIDENTIAL', 'COMMERCIAL', 'MIXED', 'WAREHOUSE')),
  record_status varchar(16) NOT NULL DEFAULT 'ACTIVE'
    CHECK (record_status IN ('ACTIVE', 'ARCHIVED', 'DUPLICATE')),
  duplicate_of_id bigint,
  archived_at timestamptz,
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT real_estate_properties_tenant_id_id_uq UNIQUE (tenant_id, id),
  CONSTRAINT real_estate_properties_ref_uq UNIQUE (tenant_id, property_ref),
  CONSTRAINT real_estate_properties_archive_ck CHECK (
    (record_status = 'ACTIVE' AND archived_at IS NULL AND duplicate_of_id IS NULL)
    OR (record_status = 'ARCHIVED' AND archived_at IS NOT NULL AND duplicate_of_id IS NULL)
    OR (record_status = 'DUPLICATE' AND archived_at IS NOT NULL AND duplicate_of_id IS NOT NULL)
  ),
  CONSTRAINT real_estate_properties_duplicate_fk
    FOREIGN KEY (tenant_id, duplicate_of_id)
    REFERENCES real_estate_properties (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS real_estate_units (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  property_id bigint NOT NULL,
  unit_ref varchar(64) NOT NULL CHECK (btrim(unit_ref) <> ''),
  unit_type varchar(24) NOT NULL CHECK (unit_type IN ('APARTMENT', 'VILLA', 'OFFICE', 'SHOP', 'WAREHOUSE', 'OTHER')),
  occupancy_status varchar(16) NOT NULL DEFAULT 'VACANT'
    CHECK (occupancy_status IN ('VACANT', 'OCCUPIED', 'RESERVED', 'INACTIVE')),
  record_status varchar(16) NOT NULL DEFAULT 'ACTIVE'
    CHECK (record_status IN ('ACTIVE', 'ARCHIVED')),
  archived_at timestamptz,
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT real_estate_units_tenant_id_id_uq UNIQUE (tenant_id, id),
  CONSTRAINT real_estate_units_property_ref_uq UNIQUE (tenant_id, property_id, unit_ref),
  CONSTRAINT real_estate_units_property_fk
    FOREIGN KEY (tenant_id, property_id)
    REFERENCES real_estate_properties (tenant_id, id),
  CONSTRAINT real_estate_units_archive_ck CHECK (
    (record_status = 'ACTIVE' AND archived_at IS NULL)
    OR (record_status = 'ARCHIVED' AND archived_at IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS property_ownerships (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  owner_party_id bigint NOT NULL,
  property_id bigint NOT NULL,
  ownership_status varchar(16) NOT NULL DEFAULT 'ACTIVE'
    CHECK (ownership_status IN ('ACTIVE', 'ENDED', 'DISPUTED')),
  valid_from date NOT NULL,
  valid_to date,
  evidence_ref_hash char(64) CHECK (evidence_ref_hash ~ '^[0-9a-f]{64}$'),
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT property_ownerships_dates_ck CHECK (valid_to IS NULL OR valid_to >= valid_from),
  CONSTRAINT property_ownerships_owner_fk
    FOREIGN KEY (tenant_id, owner_party_id)
    REFERENCES real_estate_parties (tenant_id, id),
  CONSTRAINT property_ownerships_property_fk
    FOREIGN KEY (tenant_id, property_id)
    REFERENCES real_estate_properties (tenant_id, id),
  CONSTRAINT property_ownerships_active_uq
    UNIQUE NULLS NOT DISTINCT (tenant_id, owner_party_id, property_id, valid_to)
);

CREATE TABLE IF NOT EXISTS real_estate_leases (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  property_id bigint NOT NULL,
  unit_id bigint NOT NULL,
  owner_party_id bigint NOT NULL,
  renter_party_id bigint NOT NULL,
  contract_ref_hash char(64) NOT NULL CHECK (contract_ref_hash ~ '^[0-9a-f]{64}$'),
  contract_ref_last4 char(4),
  contract_source varchar(16) NOT NULL DEFAULT 'INTERNAL'
    CHECK (contract_source IN ('EJAR', 'INTERNAL')),
  certification_status varchar(16) NOT NULL DEFAULT 'UNVERIFIED'
    CHECK (certification_status IN ('UNVERIFIED', 'PENDING', 'CERTIFIED', 'REJECTED', 'CANCELLED')),
  certification_evidence_hash char(64)
    CHECK (certification_evidence_hash ~ '^[0-9a-f]{64} date NOT NULL,
  end_date date NOT NULL,
  annual_rent numeric(14,2) NOT NULL CHECK (annual_rent >= 0),
  currency char(3) NOT NULL DEFAULT 'SAR' CHECK (currency = 'SAR'),
  lease_status varchar(16) NOT NULL DEFAULT 'DRAFT'
    CHECK (lease_status IN ('DRAFT', 'ACTIVE', 'ENDED', 'CANCELLED')),
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT real_estate_leases_tenant_id_id_uq UNIQUE (tenant_id, id),
  CONSTRAINT real_estate_leases_dates_ck CHECK (end_date >= start_date),
  CONSTRAINT real_estate_leases_parties_ck CHECK (owner_party_id <> renter_party_id),
  CONSTRAINT real_estate_leases_contract_uq UNIQUE (tenant_id, contract_ref_hash),
  CONSTRAINT real_estate_leases_property_fk
    FOREIGN KEY (tenant_id, property_id)
    REFERENCES real_estate_properties (tenant_id, id),
  CONSTRAINT real_estate_leases_unit_fk
    FOREIGN KEY (tenant_id, unit_id)
    REFERENCES real_estate_units (tenant_id, id),
  CONSTRAINT real_estate_leases_owner_fk
    FOREIGN KEY (tenant_id, owner_party_id)
    REFERENCES real_estate_parties (tenant_id, id),
  CONSTRAINT real_estate_leases_renter_fk
    FOREIGN KEY (tenant_id, renter_party_id)
    REFERENCES real_estate_parties (tenant_id, id),
  CONSTRAINT real_estate_leases_certification_ck CHECK (
    (certification_status = 'CERTIFIED'
      AND contract_source = 'EJAR'
      AND contract_ref_last4 IS NOT NULL
      AND certification_evidence_hash IS NOT NULL
      AND certified_by IS NOT NULL
      AND certified_at IS NOT NULL)
    OR certification_status <> 'CERTIFIED'
  ),
  CONSTRAINT real_estate_leases_active_certified_ck CHECK (
    lease_status <> 'ACTIVE'
    OR (contract_source = 'EJAR' AND certification_status = 'CERTIFIED')
  )
);

CREATE INDEX IF NOT EXISTS real_estate_parties_tenant_status_idx
  ON real_estate_parties (tenant_id, party_role, record_status);
CREATE INDEX IF NOT EXISTS real_estate_properties_tenant_status_idx
  ON real_estate_properties (tenant_id, record_status);
CREATE INDEX IF NOT EXISTS real_estate_units_tenant_property_idx
  ON real_estate_units (tenant_id, property_id, occupancy_status);
CREATE INDEX IF NOT EXISTS property_ownerships_tenant_property_idx
  ON property_ownerships (tenant_id, property_id, ownership_status);
CREATE INDEX IF NOT EXISTS real_estate_leases_tenant_unit_dates_idx
  ON real_estate_leases (tenant_id, unit_id, start_date, end_date, lease_status);

COMMIT;
),
  verified_by integer,
  verified_at timestamptz,
  record_status varchar(16) NOT NULL DEFAULT 'ACTIVE'
    CHECK (record_status IN ('ACTIVE', 'ARCHIVED', 'DUPLICATE')),
  duplicate_of_id bigint,
  archived_at timestamptz,
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT real_estate_parties_tenant_id_id_uq UNIQUE (tenant_id, id),
  CONSTRAINT real_estate_parties_tenant_identity_role_uq
    UNIQUE (tenant_id, party_role, identity_ref_hash),
  CONSTRAINT real_estate_parties_archive_ck CHECK (
    (record_status = 'ACTIVE' AND archived_at IS NULL AND duplicate_of_id IS NULL)
    OR (record_status = 'ARCHIVED' AND archived_at IS NOT NULL AND duplicate_of_id IS NULL)
    OR (record_status = 'DUPLICATE' AND archived_at IS NOT NULL AND duplicate_of_id IS NOT NULL)
  ),
  CONSTRAINT real_estate_parties_duplicate_fk
    FOREIGN KEY (tenant_id, duplicate_of_id)
    REFERENCES real_estate_parties (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS real_estate_properties (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  property_ref varchar(64) NOT NULL CHECK (btrim(property_ref) <> ''),
  name varchar(200) NOT NULL CHECK (btrim(name) <> ''),
  city varchar(100) NOT NULL,
  district varchar(120),
  national_address_short_code varchar(16),
  usage_type varchar(24) NOT NULL CHECK (usage_type IN ('RESIDENTIAL', 'COMMERCIAL', 'MIXED', 'WAREHOUSE')),
  record_status varchar(16) NOT NULL DEFAULT 'ACTIVE'
    CHECK (record_status IN ('ACTIVE', 'ARCHIVED', 'DUPLICATE')),
  duplicate_of_id bigint,
  archived_at timestamptz,
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT real_estate_properties_tenant_id_id_uq UNIQUE (tenant_id, id),
  CONSTRAINT real_estate_properties_ref_uq UNIQUE (tenant_id, property_ref),
  CONSTRAINT real_estate_properties_archive_ck CHECK (
    (record_status = 'ACTIVE' AND archived_at IS NULL AND duplicate_of_id IS NULL)
    OR (record_status = 'ARCHIVED' AND archived_at IS NOT NULL AND duplicate_of_id IS NULL)
    OR (record_status = 'DUPLICATE' AND archived_at IS NOT NULL AND duplicate_of_id IS NOT NULL)
  ),
  CONSTRAINT real_estate_properties_duplicate_fk
    FOREIGN KEY (tenant_id, duplicate_of_id)
    REFERENCES real_estate_properties (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS real_estate_units (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  property_id bigint NOT NULL,
  unit_ref varchar(64) NOT NULL CHECK (btrim(unit_ref) <> ''),
  unit_type varchar(24) NOT NULL CHECK (unit_type IN ('APARTMENT', 'VILLA', 'OFFICE', 'SHOP', 'WAREHOUSE', 'OTHER')),
  occupancy_status varchar(16) NOT NULL DEFAULT 'VACANT'
    CHECK (occupancy_status IN ('VACANT', 'OCCUPIED', 'RESERVED', 'INACTIVE')),
  record_status varchar(16) NOT NULL DEFAULT 'ACTIVE'
    CHECK (record_status IN ('ACTIVE', 'ARCHIVED')),
  archived_at timestamptz,
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT real_estate_units_tenant_id_id_uq UNIQUE (tenant_id, id),
  CONSTRAINT real_estate_units_property_ref_uq UNIQUE (tenant_id, property_id, unit_ref),
  CONSTRAINT real_estate_units_property_fk
    FOREIGN KEY (tenant_id, property_id)
    REFERENCES real_estate_properties (tenant_id, id),
  CONSTRAINT real_estate_units_archive_ck CHECK (
    (record_status = 'ACTIVE' AND archived_at IS NULL)
    OR (record_status = 'ARCHIVED' AND archived_at IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS property_ownerships (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  owner_party_id bigint NOT NULL,
  property_id bigint NOT NULL,
  ownership_status varchar(16) NOT NULL DEFAULT 'ACTIVE'
    CHECK (ownership_status IN ('ACTIVE', 'ENDED', 'DISPUTED')),
  valid_from date NOT NULL,
  valid_to date,
  evidence_ref_hash char(64) CHECK (evidence_ref_hash ~ '^[0-9a-f]{64}$'),
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT property_ownerships_dates_ck CHECK (valid_to IS NULL OR valid_to >= valid_from),
  CONSTRAINT property_ownerships_owner_fk
    FOREIGN KEY (tenant_id, owner_party_id)
    REFERENCES real_estate_parties (tenant_id, id),
  CONSTRAINT property_ownerships_property_fk
    FOREIGN KEY (tenant_id, property_id)
    REFERENCES real_estate_properties (tenant_id, id),
  CONSTRAINT property_ownerships_active_uq
    UNIQUE NULLS NOT DISTINCT (tenant_id, owner_party_id, property_id, valid_to)
);

CREATE TABLE IF NOT EXISTS real_estate_leases (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  property_id bigint NOT NULL,
  unit_id bigint NOT NULL,
  owner_party_id bigint NOT NULL,
  renter_party_id bigint NOT NULL,
  contract_ref_hash char(64) NOT NULL CHECK (contract_ref_hash ~ '^[0-9a-f]{64}$'),
  contract_ref_last4 char(4),
  contract_source varchar(16) NOT NULL DEFAULT 'INTERNAL'
    CHECK (contract_source IN ('EJAR', 'INTERNAL')),
  certification_status varchar(16) NOT NULL DEFAULT 'UNVERIFIED'
    CHECK (certification_status IN ('UNVERIFIED', 'PENDING', 'CERTIFIED', 'REJECTED', 'CANCELLED')),
  start_date date NOT NULL,
  end_date date NOT NULL,
  annual_rent numeric(14,2) NOT NULL CHECK (annual_rent >= 0),
  currency char(3) NOT NULL DEFAULT 'SAR' CHECK (currency = 'SAR'),
  lease_status varchar(16) NOT NULL DEFAULT 'DRAFT'
    CHECK (lease_status IN ('DRAFT', 'ACTIVE', 'ENDED', 'CANCELLED')),
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT real_estate_leases_tenant_id_id_uq UNIQUE (tenant_id, id),
  CONSTRAINT real_estate_leases_dates_ck CHECK (end_date >= start_date),
  CONSTRAINT real_estate_leases_parties_ck CHECK (owner_party_id <> renter_party_id),
  CONSTRAINT real_estate_leases_contract_uq UNIQUE (tenant_id, contract_ref_hash),
  CONSTRAINT real_estate_leases_property_fk
    FOREIGN KEY (tenant_id, property_id)
    REFERENCES real_estate_properties (tenant_id, id),
  CONSTRAINT real_estate_leases_unit_fk
    FOREIGN KEY (tenant_id, unit_id)
    REFERENCES real_estate_units (tenant_id, id),
  CONSTRAINT real_estate_leases_owner_fk
    FOREIGN KEY (tenant_id, owner_party_id)
    REFERENCES real_estate_parties (tenant_id, id),
  CONSTRAINT real_estate_leases_renter_fk
    FOREIGN KEY (tenant_id, renter_party_id)
    REFERENCES real_estate_parties (tenant_id, id),
  CONSTRAINT real_estate_leases_ejar_ck CHECK (
    contract_source <> 'EJAR' OR certification_status <> 'CERTIFIED' OR contract_ref_last4 IS NOT NULL
  ),
  CONSTRAINT real_estate_leases_active_certified_ck CHECK (
    lease_status <> 'ACTIVE'
    OR (contract_source = 'EJAR' AND certification_status = 'CERTIFIED')
  )
);

CREATE INDEX IF NOT EXISTS real_estate_parties_tenant_status_idx
  ON real_estate_parties (tenant_id, party_role, record_status);
CREATE INDEX IF NOT EXISTS real_estate_properties_tenant_status_idx
  ON real_estate_properties (tenant_id, record_status);
CREATE INDEX IF NOT EXISTS real_estate_units_tenant_property_idx
  ON real_estate_units (tenant_id, property_id, occupancy_status);
CREATE INDEX IF NOT EXISTS property_ownerships_tenant_property_idx
  ON property_ownerships (tenant_id, property_id, ownership_status);
CREATE INDEX IF NOT EXISTS real_estate_leases_tenant_unit_dates_idx
  ON real_estate_leases (tenant_id, unit_id, start_date, end_date, lease_status);

COMMIT;
),
  certified_by integer,
  certified_at timestamptz,
  start_date date NOT NULL,
  end_date date NOT NULL,
  annual_rent numeric(14,2) NOT NULL CHECK (annual_rent >= 0),
  currency char(3) NOT NULL DEFAULT 'SAR' CHECK (currency = 'SAR'),
  lease_status varchar(16) NOT NULL DEFAULT 'DRAFT'
    CHECK (lease_status IN ('DRAFT', 'ACTIVE', 'ENDED', 'CANCELLED')),
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT real_estate_leases_tenant_id_id_uq UNIQUE (tenant_id, id),
  CONSTRAINT real_estate_leases_dates_ck CHECK (end_date >= start_date),
  CONSTRAINT real_estate_leases_parties_ck CHECK (owner_party_id <> renter_party_id),
  CONSTRAINT real_estate_leases_contract_uq UNIQUE (tenant_id, contract_ref_hash),
  CONSTRAINT real_estate_leases_property_fk
    FOREIGN KEY (tenant_id, property_id)
    REFERENCES real_estate_properties (tenant_id, id),
  CONSTRAINT real_estate_leases_unit_fk
    FOREIGN KEY (tenant_id, unit_id)
    REFERENCES real_estate_units (tenant_id, id),
  CONSTRAINT real_estate_leases_owner_fk
    FOREIGN KEY (tenant_id, owner_party_id)
    REFERENCES real_estate_parties (tenant_id, id),
  CONSTRAINT real_estate_leases_renter_fk
    FOREIGN KEY (tenant_id, renter_party_id)
    REFERENCES real_estate_parties (tenant_id, id),
  CONSTRAINT real_estate_leases_ejar_ck CHECK (
    contract_source <> 'EJAR' OR certification_status <> 'CERTIFIED' OR contract_ref_last4 IS NOT NULL
  ),
  CONSTRAINT real_estate_leases_active_certified_ck CHECK (
    lease_status <> 'ACTIVE'
    OR (contract_source = 'EJAR' AND certification_status = 'CERTIFIED')
  )
);

CREATE INDEX IF NOT EXISTS real_estate_parties_tenant_status_idx
  ON real_estate_parties (tenant_id, party_role, record_status);
CREATE INDEX IF NOT EXISTS real_estate_properties_tenant_status_idx
  ON real_estate_properties (tenant_id, record_status);
CREATE INDEX IF NOT EXISTS real_estate_units_tenant_property_idx
  ON real_estate_units (tenant_id, property_id, occupancy_status);
CREATE INDEX IF NOT EXISTS property_ownerships_tenant_property_idx
  ON property_ownerships (tenant_id, property_id, ownership_status);
CREATE INDEX IF NOT EXISTS real_estate_leases_tenant_unit_dates_idx
  ON real_estate_leases (tenant_id, unit_id, start_date, end_date, lease_status);

COMMIT;
),
  verified_by integer,
  verified_at timestamptz,
  record_status varchar(16) NOT NULL DEFAULT 'ACTIVE'
    CHECK (record_status IN ('ACTIVE', 'ARCHIVED', 'DUPLICATE')),
  duplicate_of_id bigint,
  archived_at timestamptz,
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT real_estate_parties_tenant_id_id_uq UNIQUE (tenant_id, id),
  CONSTRAINT real_estate_parties_tenant_identity_role_uq
    UNIQUE (tenant_id, party_role, identity_ref_hash),
  CONSTRAINT real_estate_parties_archive_ck CHECK (
    (record_status = 'ACTIVE' AND archived_at IS NULL AND duplicate_of_id IS NULL)
    OR (record_status = 'ARCHIVED' AND archived_at IS NOT NULL AND duplicate_of_id IS NULL)
    OR (record_status = 'DUPLICATE' AND archived_at IS NOT NULL AND duplicate_of_id IS NOT NULL)
  ),
  CONSTRAINT real_estate_parties_duplicate_fk
    FOREIGN KEY (tenant_id, duplicate_of_id)
    REFERENCES real_estate_parties (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS real_estate_properties (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  property_ref varchar(64) NOT NULL CHECK (btrim(property_ref) <> ''),
  name varchar(200) NOT NULL CHECK (btrim(name) <> ''),
  city varchar(100) NOT NULL,
  district varchar(120),
  national_address_short_code varchar(16),
  usage_type varchar(24) NOT NULL CHECK (usage_type IN ('RESIDENTIAL', 'COMMERCIAL', 'MIXED', 'WAREHOUSE')),
  record_status varchar(16) NOT NULL DEFAULT 'ACTIVE'
    CHECK (record_status IN ('ACTIVE', 'ARCHIVED', 'DUPLICATE')),
  duplicate_of_id bigint,
  archived_at timestamptz,
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT real_estate_properties_tenant_id_id_uq UNIQUE (tenant_id, id),
  CONSTRAINT real_estate_properties_ref_uq UNIQUE (tenant_id, property_ref),
  CONSTRAINT real_estate_properties_archive_ck CHECK (
    (record_status = 'ACTIVE' AND archived_at IS NULL AND duplicate_of_id IS NULL)
    OR (record_status = 'ARCHIVED' AND archived_at IS NOT NULL AND duplicate_of_id IS NULL)
    OR (record_status = 'DUPLICATE' AND archived_at IS NOT NULL AND duplicate_of_id IS NOT NULL)
  ),
  CONSTRAINT real_estate_properties_duplicate_fk
    FOREIGN KEY (tenant_id, duplicate_of_id)
    REFERENCES real_estate_properties (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS real_estate_units (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  property_id bigint NOT NULL,
  unit_ref varchar(64) NOT NULL CHECK (btrim(unit_ref) <> ''),
  unit_type varchar(24) NOT NULL CHECK (unit_type IN ('APARTMENT', 'VILLA', 'OFFICE', 'SHOP', 'WAREHOUSE', 'OTHER')),
  occupancy_status varchar(16) NOT NULL DEFAULT 'VACANT'
    CHECK (occupancy_status IN ('VACANT', 'OCCUPIED', 'RESERVED', 'INACTIVE')),
  record_status varchar(16) NOT NULL DEFAULT 'ACTIVE'
    CHECK (record_status IN ('ACTIVE', 'ARCHIVED')),
  archived_at timestamptz,
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT real_estate_units_tenant_id_id_uq UNIQUE (tenant_id, id),
  CONSTRAINT real_estate_units_property_ref_uq UNIQUE (tenant_id, property_id, unit_ref),
  CONSTRAINT real_estate_units_property_fk
    FOREIGN KEY (tenant_id, property_id)
    REFERENCES real_estate_properties (tenant_id, id),
  CONSTRAINT real_estate_units_archive_ck CHECK (
    (record_status = 'ACTIVE' AND archived_at IS NULL)
    OR (record_status = 'ARCHIVED' AND archived_at IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS property_ownerships (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  owner_party_id bigint NOT NULL,
  property_id bigint NOT NULL,
  ownership_status varchar(16) NOT NULL DEFAULT 'ACTIVE'
    CHECK (ownership_status IN ('ACTIVE', 'ENDED', 'DISPUTED')),
  valid_from date NOT NULL,
  valid_to date,
  evidence_ref_hash char(64) CHECK (evidence_ref_hash ~ '^[0-9a-f]{64}$'),
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT property_ownerships_dates_ck CHECK (valid_to IS NULL OR valid_to >= valid_from),
  CONSTRAINT property_ownerships_owner_fk
    FOREIGN KEY (tenant_id, owner_party_id)
    REFERENCES real_estate_parties (tenant_id, id),
  CONSTRAINT property_ownerships_property_fk
    FOREIGN KEY (tenant_id, property_id)
    REFERENCES real_estate_properties (tenant_id, id),
  CONSTRAINT property_ownerships_active_uq
    UNIQUE NULLS NOT DISTINCT (tenant_id, owner_party_id, property_id, valid_to)
);

CREATE TABLE IF NOT EXISTS real_estate_leases (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id varchar(64) NOT NULL,
  property_id bigint NOT NULL,
  unit_id bigint NOT NULL,
  owner_party_id bigint NOT NULL,
  renter_party_id bigint NOT NULL,
  contract_ref_hash char(64) NOT NULL CHECK (contract_ref_hash ~ '^[0-9a-f]{64}$'),
  contract_ref_last4 char(4),
  contract_source varchar(16) NOT NULL DEFAULT 'INTERNAL'
    CHECK (contract_source IN ('EJAR', 'INTERNAL')),
  certification_status varchar(16) NOT NULL DEFAULT 'UNVERIFIED'
    CHECK (certification_status IN ('UNVERIFIED', 'PENDING', 'CERTIFIED', 'REJECTED', 'CANCELLED')),
  start_date date NOT NULL,
  end_date date NOT NULL,
  annual_rent numeric(14,2) NOT NULL CHECK (annual_rent >= 0),
  currency char(3) NOT NULL DEFAULT 'SAR' CHECK (currency = 'SAR'),
  lease_status varchar(16) NOT NULL DEFAULT 'DRAFT'
    CHECK (lease_status IN ('DRAFT', 'ACTIVE', 'ENDED', 'CANCELLED')),
  created_by integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT real_estate_leases_tenant_id_id_uq UNIQUE (tenant_id, id),
  CONSTRAINT real_estate_leases_dates_ck CHECK (end_date >= start_date),
  CONSTRAINT real_estate_leases_parties_ck CHECK (owner_party_id <> renter_party_id),
  CONSTRAINT real_estate_leases_contract_uq UNIQUE (tenant_id, contract_ref_hash),
  CONSTRAINT real_estate_leases_property_fk
    FOREIGN KEY (tenant_id, property_id)
    REFERENCES real_estate_properties (tenant_id, id),
  CONSTRAINT real_estate_leases_unit_fk
    FOREIGN KEY (tenant_id, unit_id)
    REFERENCES real_estate_units (tenant_id, id),
  CONSTRAINT real_estate_leases_owner_fk
    FOREIGN KEY (tenant_id, owner_party_id)
    REFERENCES real_estate_parties (tenant_id, id),
  CONSTRAINT real_estate_leases_renter_fk
    FOREIGN KEY (tenant_id, renter_party_id)
    REFERENCES real_estate_parties (tenant_id, id),
  CONSTRAINT real_estate_leases_ejar_ck CHECK (
    contract_source <> 'EJAR' OR certification_status <> 'CERTIFIED' OR contract_ref_last4 IS NOT NULL
  ),
  CONSTRAINT real_estate_leases_active_certified_ck CHECK (
    lease_status <> 'ACTIVE'
    OR (contract_source = 'EJAR' AND certification_status = 'CERTIFIED')
  )
);

CREATE INDEX IF NOT EXISTS real_estate_parties_tenant_status_idx
  ON real_estate_parties (tenant_id, party_role, record_status);
CREATE INDEX IF NOT EXISTS real_estate_properties_tenant_status_idx
  ON real_estate_properties (tenant_id, record_status);
CREATE INDEX IF NOT EXISTS real_estate_units_tenant_property_idx
  ON real_estate_units (tenant_id, property_id, occupancy_status);
CREATE INDEX IF NOT EXISTS property_ownerships_tenant_property_idx
  ON property_ownerships (tenant_id, property_id, ownership_status);
CREATE INDEX IF NOT EXISTS real_estate_leases_tenant_unit_dates_idx
  ON real_estate_leases (tenant_id, unit_id, start_date, end_date, lease_status);

COMMIT;
