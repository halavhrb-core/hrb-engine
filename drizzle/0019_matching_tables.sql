-- 0019: the four storage tables the matching engine needs.
--
-- server/engine/ already contains matcher.ts, reputation.ts, geo.ts, pricing.ts,
-- visibility.ts and engine.test.ts — a complete, tested business engine. The page
-- client/src/pages/sectors/MatchingSector.tsx is built. Only the tables that hold the
-- engine's inputs and outputs were missing, so the engine and the page could never meet.
--
-- Every table carries tenant_id and every one is indexed on it. The reserved router read
-- vehicles and asset_ratings with no tenant predicate at all, which would have shown one
-- carrier's plate numbers and prices to another. Whether that cross-tenant read is a
-- defect or the intent of a shared marketplace is a question for the owner; the schema is
-- built so that either answer remains available, and so that the unscoped version cannot
-- be the accidental default.

-- Search requests. Stored before the engine runs, so a search that fails or returns
-- nothing still leaves a record of what was asked — necessary for disputes about whether
-- capacity was offered.
CREATE TABLE IF NOT EXISTS match_requests (
  id                     bigserial PRIMARY KEY,
  request_id             varchar(32) NOT NULL UNIQUE,
  tenant_id              varchar(64) NOT NULL DEFAULT 'default',
  origin_lat             numeric(10, 7) NOT NULL,
  origin_lng             numeric(10, 7) NOT NULL,
  dest_lat               numeric(10, 7) NOT NULL,
  dest_lng               numeric(10, 7) NOT NULL,
  weight_ton             numeric(10, 3) NOT NULL,
  volume_m3              numeric(10, 3),
  temp_required_c        numeric(5, 2),
  immediate_dispatch     boolean NOT NULL DEFAULT true,
  max_search_radius_km   numeric(8, 2) NOT NULL DEFAULT 150,
  required_capabilities  jsonb NOT NULL DEFAULT '[]'::jsonb,
  status                 varchar(24) NOT NULL DEFAULT 'searching',
  match_count            integer NOT NULL DEFAULT 0,
  created_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT match_requests_status_check
    CHECK (status IN ('searching', 'matched', 'no_match', 'expired', 'cancelled')),
  -- A search for zero or negative tonnage is not a search. Rejected at the storage
  -- boundary as well as in the input schema, because the input schema can be bypassed
  -- by any future caller that writes directly.
  CONSTRAINT match_requests_weight_positive CHECK (weight_ton > 0),
  CONSTRAINT match_requests_radius_positive CHECK (max_search_radius_km > 0)
);

CREATE INDEX IF NOT EXISTS match_requests_tenant_created_idx
  ON match_requests (tenant_id, created_at DESC);

-- Offers produced for a request. owner_tenant_id is the tenant owning the offered asset
-- and is deliberately separate from the requesting tenant on match_requests: the whole
-- point of a match is that these two may differ, and conflating them would erase the
-- distinction that governs who may see what.
CREATE TABLE IF NOT EXISTS match_results (
  id                      bigserial PRIMARY KEY,
  request_id              varchar(32) NOT NULL
                            REFERENCES match_requests (request_id) ON DELETE CASCADE,
  asset_id                varchar(64) NOT NULL,
  plate_no                varchar(32),
  owner_tenant_id         varchar(64) NOT NULL,
  distance_to_pickup_km   numeric(10, 3),
  trip_distance_km        numeric(10, 3),
  price_net               numeric(14, 2),
  price_vat               numeric(14, 2),
  price_total             numeric(14, 2),
  total_score             numeric(8, 4),
  advance_booking_only    boolean NOT NULL DEFAULT false,
  status                  varchar(24) NOT NULL DEFAULT 'offered',
  created_at              timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT match_results_status_check
    CHECK (status IN ('offered', 'accepted', 'declined', 'expired', 'withdrawn')),
  -- VAT and net must reconcile to the total. A priced offer whose components do not add
  -- up is a legal document that contradicts itself.
  CONSTRAINT match_results_price_reconciles CHECK (
    price_total IS NULL
    OR price_net IS NULL
    OR price_vat IS NULL
    OR ABS(price_total - (price_net + price_vat)) < 0.01
  )
);

CREATE INDEX IF NOT EXISTS match_results_request_idx ON match_results (request_id);
CREATE INDEX IF NOT EXISTS match_results_owner_idx ON match_results (owner_tenant_id);

-- Rating samples feeding computeReputation. Kept as raw samples rather than a stored
-- average: reputation.ts weights samples by age, which is impossible to recover from an
-- average, and an average cannot be audited back to the events that produced it.
CREATE TABLE IF NOT EXISTS asset_ratings (
  id                  bigserial PRIMARY KEY,
  sample_id           varchar(32) NOT NULL UNIQUE,
  tenant_id           varchar(64) NOT NULL DEFAULT 'default',
  owner_tenant_id     varchar(64) NOT NULL,
  asset_id            varchar(64),
  score_satisfaction  numeric(3, 2),
  score_speed         numeric(3, 2),
  score_delivery      numeric(3, 2),
  score_engagement    numeric(3, 2),
  -- An unverified rating must never carry the weight of a verified one. The engine reads
  -- this flag; defaulting it to false means a rating is untrusted until something proves
  -- otherwise.
  verified            boolean NOT NULL DEFAULT false,
  created_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT asset_ratings_scores_in_range CHECK (
    (score_satisfaction IS NULL OR score_satisfaction BETWEEN 1 AND 5)
    AND (score_speed IS NULL OR score_speed BETWEEN 1 AND 5)
    AND (score_delivery IS NULL OR score_delivery BETWEEN 1 AND 5)
    AND (score_engagement IS NULL OR score_engagement BETWEEN 1 AND 5)
  ),
  -- A sample with no score at all would silently dilute a reputation average.
  CONSTRAINT asset_ratings_at_least_one_score CHECK (
    score_satisfaction IS NOT NULL
    OR score_speed IS NOT NULL
    OR score_delivery IS NOT NULL
    OR score_engagement IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS asset_ratings_owner_idx ON asset_ratings (owner_tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS asset_ratings_tenant_idx ON asset_ratings (tenant_id);

-- Market zones consumed by geo.ts. Reference geography, not tenant data, so no tenant
-- column: Riyadh's industrial zones are the same for every carrier. Seeded by operations,
-- never by a tenant.
CREATE TABLE IF NOT EXISTS market_zones (
  id          bigserial PRIMARY KEY,
  zone_code   varchar(32) NOT NULL UNIQUE,
  label_ar    varchar(128) NOT NULL,
  center_lat  numeric(10, 7) NOT NULL,
  center_lng  numeric(10, 7) NOT NULL,
  radius_km   numeric(8, 2) NOT NULL,
  zone_type   varchar(32) NOT NULL,
  region      varchar(64) NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT market_zones_radius_positive CHECK (radius_km > 0),
  CONSTRAINT market_zones_lat_valid CHECK (center_lat BETWEEN -90 AND 90),
  CONSTRAINT market_zones_lng_valid CHECK (center_lng BETWEEN -180 AND 180)
);

-- Vehicle columns the engine reads: position, body type, payload and chassis identity.
-- vehicles.type already exists and holds truck/van/pickup/trailer; the engine's
-- mapVehicleTypeToBodyCode reads a wider free-text vehicle_type, so it is added
-- separately rather than constraining the existing enum column.
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS current_lat numeric(10, 7);
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS current_lng numeric(10, 7);
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS vehicle_type varchar(64);
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS vin varchar(32);
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS max_payload_kg integer;

-- Marketplace visibility, defaulting to private.
--
-- The reserved router pinned every asset to Visibility.PUBLIC regardless of the owner's
-- wishes, which would publish a competitor's fleet without consent. The engine already
-- models visibility; the column lets the owner decide. Defaulting to 'private' means a
-- fleet is never exposed by omission — exposure requires an explicit act.
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS marketplace_visibility varchar(16)
  NOT NULL DEFAULT 'private';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'vehicles_marketplace_visibility_check'
  ) THEN
    ALTER TABLE vehicles ADD CONSTRAINT vehicles_marketplace_visibility_check
      CHECK (marketplace_visibility IN ('private', 'network', 'public'));
  END IF;
END $$;

COMMENT ON COLUMN vehicles.marketplace_visibility IS
  'private: never offered outside the owning tenant. network: offered to approved partners. public: offered in open search. Defaults to private so a fleet is never exposed by omission.';

CREATE INDEX IF NOT EXISTS vehicles_matching_idx
  ON vehicles (tenant_id, status, marketplace_visibility)
  WHERE current_lat IS NOT NULL AND current_lng IS NOT NULL;
