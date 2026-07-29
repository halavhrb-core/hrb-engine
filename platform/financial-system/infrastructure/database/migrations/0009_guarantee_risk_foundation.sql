BEGIN;

CREATE TABLE guarantee_rule_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES organizations(id),
  legal_entity_id uuid NOT NULL,
  version text NOT NULL CHECK (NULLIF(btrim(version), '') IS NOT NULL),
  effective_on date NOT NULL,
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  policy_limit_minor bigint NOT NULL CHECK (policy_limit_minor > 0),
  tier2_from_minor bigint NOT NULL CHECK (tier2_from_minor > 0),
  tier3_from_minor bigint NOT NULL CHECK (tier3_from_minor > tier2_from_minor),
  elevated_goods text[] NOT NULL DEFAULT '{}'::text[] CHECK (
    array_position(elevated_goods, NULL) IS NULL
    AND elevated_goods <@ ARRAY['general', 'perishable', 'pharma', 'high_value']::text[]
  ),
  premium_rates_ppm jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (
    jsonb_typeof(premium_rates_ppm) = 'object'
  ),
  domestic_route_factor_ppm bigint NOT NULL CHECK (
    domestic_route_factor_ppm BETWEEN 1 AND 10000000
  ),
  cross_border_route_factor_ppm bigint CHECK (
    cross_border_route_factor_ppm BETWEEN 1 AND 10000000
  ),
  telematics_discount_ppm bigint NOT NULL DEFAULT 0 CHECK (
    telematics_discount_ppm BETWEEN 0 AND 1000000
  ),
  status text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'approved')),
  created_by_actor_id uuid NOT NULL,
  approved_by_actor_id uuid,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  approved_at timestamptz,
  UNIQUE (tenant_id, legal_entity_id, id),
  UNIQUE (tenant_id, legal_entity_id, version),
  FOREIGN KEY (tenant_id, legal_entity_id)
    REFERENCES legal_entities(tenant_id, id),
  FOREIGN KEY (tenant_id, created_by_actor_id)
    REFERENCES users(tenant_id, id),
  FOREIGN KEY (tenant_id, approved_by_actor_id)
    REFERENCES users(tenant_id, id),
  CHECK (tier3_from_minor <= policy_limit_minor),
  CHECK (
    (status = 'proposed' AND approved_by_actor_id IS NULL AND approved_at IS NULL)
    OR
    (
      status = 'approved'
      AND approved_by_actor_id IS NOT NULL
      AND approved_at IS NOT NULL
      AND approved_by_actor_id <> created_by_actor_id
    )
  )
);

CREATE TABLE guarantee_instruments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES organizations(id),
  legal_entity_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  kind text NOT NULL CHECK (
    kind IN ('open_cargo_policy', 'per_shipment_certificate', 'bank_guarantee')
  ),
  reference text NOT NULL CHECK (NULLIF(btrim(reference), '') IS NOT NULL),
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  issuer_approved boolean NOT NULL DEFAULT false,
  coverage_limit_minor bigint NOT NULL CHECK (coverage_limit_minor > 0),
  valid_from date NOT NULL,
  valid_to date NOT NULL CHECK (valid_to >= valid_from),
  covered_goods text[] NOT NULL DEFAULT '{}'::text[] CHECK (
    array_position(covered_goods, NULL) IS NULL
    AND covered_goods <@ ARRAY['general', 'perishable', 'pharma', 'high_value']::text[]
  ),
  covers_cross_border boolean NOT NULL DEFAULT false,
  reefer_breakdown_clause boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'proposed' CHECK (
    status IN ('proposed', 'verified', 'revoked')
  ),
  created_by_actor_id uuid NOT NULL,
  verified_by_actor_id uuid,
  revoked_by_actor_id uuid,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  verified_at timestamptz,
  revoked_at timestamptz,
  revocation_reason text,
  UNIQUE (tenant_id, legal_entity_id, branch_id, id),
  UNIQUE (tenant_id, legal_entity_id, reference),
  FOREIGN KEY (tenant_id, legal_entity_id)
    REFERENCES legal_entities(tenant_id, id),
  FOREIGN KEY (tenant_id, legal_entity_id, branch_id)
    REFERENCES branches(tenant_id, legal_entity_id, id),
  FOREIGN KEY (tenant_id, created_by_actor_id)
    REFERENCES users(tenant_id, id),
  FOREIGN KEY (tenant_id, verified_by_actor_id)
    REFERENCES users(tenant_id, id),
  FOREIGN KEY (tenant_id, revoked_by_actor_id)
    REFERENCES users(tenant_id, id),
  CHECK (kind = 'bank_guarantee' OR cardinality(covered_goods) > 0),
  CHECK (
    (
      status = 'proposed'
      AND verified_by_actor_id IS NULL
      AND verified_at IS NULL
      AND revoked_by_actor_id IS NULL
      AND revoked_at IS NULL
      AND revocation_reason IS NULL
    )
    OR
    (
      status = 'verified'
      AND verified_by_actor_id IS NOT NULL
      AND verified_at IS NOT NULL
      AND verified_by_actor_id <> created_by_actor_id
      AND revoked_by_actor_id IS NULL
      AND revoked_at IS NULL
      AND revocation_reason IS NULL
    )
    OR
    (
      status = 'revoked'
      AND verified_by_actor_id IS NOT NULL
      AND verified_at IS NOT NULL
      AND revoked_by_actor_id IS NOT NULL
      AND revoked_at IS NOT NULL
      AND revoked_at >= verified_at
      AND NULLIF(btrim(revocation_reason), '') IS NOT NULL
    )
  )
);

CREATE TABLE guarantee_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES organizations(id),
  legal_entity_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  shipment_reference text NOT NULL CHECK (
    NULLIF(btrim(shipment_reference), '') IS NOT NULL
  ),
  evaluation_sequence integer NOT NULL CHECK (evaluation_sequence > 0),
  ship_date date NOT NULL,
  declared_value_minor bigint NOT NULL CHECK (declared_value_minor > 0),
  currency char(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  goods_class text NOT NULL CHECK (
    goods_class IN ('general', 'perishable', 'pharma', 'high_value')
  ),
  cross_border boolean NOT NULL,
  reefer_required boolean NOT NULL,
  signature_level text NOT NULL CHECK (
    signature_level IN ('simple', 'advanced', 'qualified')
  ),
  sensor_check_passed boolean,
  electronic_seal_verified boolean,
  rule_set_id uuid NOT NULL,
  tier text NOT NULL CHECK (
    tier IN (
      'T1_LIABILITY_ONLY',
      'T2_AUTO_DECLARE',
      'T3_DECLARE_PLUS',
      'T4_BEYOND_POLICY'
    )
  ),
  instrument_ids uuid[] NOT NULL DEFAULT '{}'::uuid[] CHECK (
    array_position(instrument_ids, NULL) IS NULL
  ),
  tenant_admin_approval_actor_id uuid,
  finance_manager_approval_actor_id uuid,
  approved boolean NOT NULL,
  reason_codes text[] NOT NULL DEFAULT '{}'::text[] CHECK (
    array_position(reason_codes, NULL) IS NULL
    AND NOT ('' = ANY(reason_codes))
    AND reason_codes <@ ARRAY[
      'RULE_CURRENCY_MISMATCH',
      'BASE_INSTRUMENT_REQUIRED',
      'EXCESS_INSTRUMENT_REQUIRED',
      'INSTRUMENT_SCOPE_MISMATCH',
      'INSTRUMENT_CURRENCY_MISMATCH',
      'INSTRUMENT_ISSUER_NOT_APPROVED',
      'INSTRUMENT_COVERAGE_INSUFFICIENT',
      'INSTRUMENT_NOT_EFFECTIVE',
      'INSTRUMENT_GOODS_NOT_COVERED',
      'INSTRUMENT_CROSS_BORDER_NOT_COVERED',
      'INSTRUMENT_REEFER_NOT_COVERED',
      'SIGNATURE_LEVEL_INSUFFICIENT',
      'SENSOR_CHECK_REQUIRED',
      'ELECTRONIC_SEAL_REQUIRED',
      'DUAL_APPROVAL_REQUIRED',
      'DUAL_APPROVAL_ACTORS_MUST_DIFFER',
      'EVALUATOR_APPROVAL_PROHIBITED'
    ]::text[]
  ),
  premium_estimate_minor bigint CHECK (premium_estimate_minor >= 0),
  created_by_actor_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (
    tenant_id, legal_entity_id, branch_id, shipment_reference, evaluation_sequence
  ),
  UNIQUE (tenant_id, legal_entity_id, branch_id, id),
  FOREIGN KEY (tenant_id, legal_entity_id)
    REFERENCES legal_entities(tenant_id, id),
  FOREIGN KEY (tenant_id, legal_entity_id, branch_id)
    REFERENCES branches(tenant_id, legal_entity_id, id),
  FOREIGN KEY (tenant_id, legal_entity_id, rule_set_id)
    REFERENCES guarantee_rule_sets(tenant_id, legal_entity_id, id),
  FOREIGN KEY (tenant_id, tenant_admin_approval_actor_id)
    REFERENCES users(tenant_id, id),
  FOREIGN KEY (tenant_id, finance_manager_approval_actor_id)
    REFERENCES users(tenant_id, id),
  FOREIGN KEY (tenant_id, created_by_actor_id)
    REFERENCES users(tenant_id, id),
  CHECK (
    (approved AND cardinality(reason_codes) = 0)
    OR
    (NOT approved AND cardinality(reason_codes) > 0)
  ),
  CHECK (
    tier = 'T4_BEYOND_POLICY'
    OR (
      tenant_admin_approval_actor_id IS NULL
      AND finance_manager_approval_actor_id IS NULL
    )
  )
);

CREATE INDEX guarantee_instruments_status_validity
  ON guarantee_instruments (
    tenant_id, legal_entity_id, branch_id, status, valid_from, valid_to
  );
CREATE INDEX guarantee_decisions_shipment_date
  ON guarantee_decisions (tenant_id, legal_entity_id, branch_id, ship_date);

CREATE FUNCTION app.guard_guarantee_rule_set() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'guarantee rule sets cannot be deleted';
  END IF;
  IF app.current_actor_id() IS NULL THEN
    RAISE EXCEPTION 'guarantee rule set requires an authenticated database actor';
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.created_at := clock_timestamp();
    IF cardinality(NEW.elevated_goods) <> (
      SELECT count(DISTINCT goods)
      FROM unnest(NEW.elevated_goods) AS item(goods)
    ) THEN
      RAISE EXCEPTION 'guarantee elevated goods must be unique';
    END IF;
    IF EXISTS (
      SELECT 1
      FROM jsonb_each(NEW.premium_rates_ppm) AS rate(goods, value)
      WHERE rate.goods NOT IN ('general', 'perishable', 'pharma', 'high_value')
        OR CASE
          WHEN jsonb_typeof(rate.value) <> 'number' THEN true
          WHEN rate.value::text !~ '^[0-9]+$' THEN true
          ELSE (rate.value::text)::numeric > 1000000
        END
    ) THEN
      RAISE EXCEPTION 'guarantee premium rates must be reviewed integer ppm values';
    END IF;
    IF NEW.status <> 'proposed'
      OR NEW.created_by_actor_id IS DISTINCT FROM app.current_actor_id()
      OR NOT app.actor_has_role_scope(
        app.current_actor_id(), 'finance_manager',
        NEW.tenant_id, NEW.legal_entity_id, NULL
      )
    THEN
      RAISE EXCEPTION 'guarantee rule set requires a scoped finance manager proposal';
    END IF;
    RETURN NEW;
  END IF;

  IF ROW(
    NEW.tenant_id,
    NEW.legal_entity_id,
    NEW.version,
    NEW.effective_on,
    NEW.currency,
    NEW.policy_limit_minor,
    NEW.tier2_from_minor,
    NEW.tier3_from_minor,
    NEW.elevated_goods,
    NEW.premium_rates_ppm,
    NEW.domestic_route_factor_ppm,
    NEW.cross_border_route_factor_ppm,
    NEW.telematics_discount_ppm,
    NEW.created_by_actor_id,
    NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.tenant_id,
    OLD.legal_entity_id,
    OLD.version,
    OLD.effective_on,
    OLD.currency,
    OLD.policy_limit_minor,
    OLD.tier2_from_minor,
    OLD.tier3_from_minor,
    OLD.elevated_goods,
    OLD.premium_rates_ppm,
    OLD.domestic_route_factor_ppm,
    OLD.cross_border_route_factor_ppm,
    OLD.telematics_discount_ppm,
    OLD.created_by_actor_id,
    OLD.created_at
  ) THEN
    RAISE EXCEPTION 'guarantee rule set content and scope are immutable';
  END IF;

  IF OLD.status <> 'proposed'
    OR NEW.status <> 'approved'
    OR NEW.approved_by_actor_id IS DISTINCT FROM app.current_actor_id()
    OR NEW.approved_by_actor_id = NEW.created_by_actor_id
    OR NOT app.actor_has_role_scope(
      app.current_actor_id(), 'approver',
      NEW.tenant_id, NEW.legal_entity_id, NULL
    )
  THEN
    RAISE EXCEPTION 'guarantee rule set requires independent scoped approval';
  END IF;
  NEW.approved_at := clock_timestamp();
  RETURN NEW;
END $$;

CREATE FUNCTION app.guard_guarantee_instrument() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'guarantee instruments cannot be deleted';
  END IF;
  IF app.current_actor_id() IS NULL THEN
    RAISE EXCEPTION 'guarantee instrument requires an authenticated database actor';
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.created_at := clock_timestamp();
    IF cardinality(NEW.covered_goods) <> (
      SELECT count(DISTINCT goods)
      FROM unnest(NEW.covered_goods) AS item(goods)
    ) THEN
      RAISE EXCEPTION 'guarantee instrument goods coverage must be unique';
    END IF;
    IF NEW.status <> 'proposed'
      OR NEW.created_by_actor_id IS DISTINCT FROM app.current_actor_id()
      OR NOT (
        app.actor_has_role_scope(
          app.current_actor_id(), 'accountant',
          NEW.tenant_id, NEW.legal_entity_id, NEW.branch_id
        )
        OR app.actor_has_role_scope(
          app.current_actor_id(), 'finance_manager',
          NEW.tenant_id, NEW.legal_entity_id, NEW.branch_id
        )
      )
    THEN
      RAISE EXCEPTION 'guarantee instrument requires a scoped accounting proposal';
    END IF;
    RETURN NEW;
  END IF;

  IF ROW(
    NEW.tenant_id,
    NEW.legal_entity_id,
    NEW.branch_id,
    NEW.kind,
    NEW.reference,
    NEW.currency,
    NEW.issuer_approved,
    NEW.coverage_limit_minor,
    NEW.valid_from,
    NEW.valid_to,
    NEW.covered_goods,
    NEW.covers_cross_border,
    NEW.reefer_breakdown_clause,
    NEW.created_by_actor_id,
    NEW.created_at
  ) IS DISTINCT FROM ROW(
    OLD.tenant_id,
    OLD.legal_entity_id,
    OLD.branch_id,
    OLD.kind,
    OLD.reference,
    OLD.currency,
    OLD.issuer_approved,
    OLD.coverage_limit_minor,
    OLD.valid_from,
    OLD.valid_to,
    OLD.covered_goods,
    OLD.covers_cross_border,
    OLD.reefer_breakdown_clause,
    OLD.created_by_actor_id,
    OLD.created_at
  ) THEN
    RAISE EXCEPTION 'guarantee instrument content and scope are immutable';
  END IF;

  IF OLD.status = 'proposed' AND NEW.status = 'verified' THEN
    IF NEW.verified_by_actor_id IS DISTINCT FROM app.current_actor_id()
      OR NEW.verified_by_actor_id = NEW.created_by_actor_id
      OR NOT app.actor_has_role_scope(
        app.current_actor_id(), 'approver',
        NEW.tenant_id, NEW.legal_entity_id, NEW.branch_id
      )
    THEN
      RAISE EXCEPTION 'guarantee instrument verification requires an independent scoped approver';
    END IF;
    NEW.verified_at := clock_timestamp();
    RETURN NEW;
  END IF;

  IF OLD.status = 'verified' AND NEW.status = 'revoked' THEN
    IF NEW.verified_by_actor_id IS DISTINCT FROM OLD.verified_by_actor_id
      OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
      OR NEW.revoked_by_actor_id IS DISTINCT FROM app.current_actor_id()
      OR NULLIF(btrim(NEW.revocation_reason), '') IS NULL
      OR NOT app.actor_has_role_scope(
        app.current_actor_id(), 'approver',
        NEW.tenant_id, NEW.legal_entity_id, NEW.branch_id
      )
    THEN
      RAISE EXCEPTION 'guarantee instrument revocation requires a scoped approver and reason';
    END IF;
    NEW.revoked_at := clock_timestamp();
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'invalid guarantee instrument lifecycle transition';
END $$;

CREATE FUNCTION app.guard_guarantee_decision() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, app
AS $$
DECLARE
  rule_status text;
  rule_effective_on date;
  rule_currency char(3);
  policy_limit bigint;
  tier2_limit bigint;
  tier3_limit bigint;
  elevated text[];
  expected_tier text;
  distinct_instrument_count integer;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'guarantee decisions are append-only';
  END IF;
  IF app.current_actor_id() IS NULL
    OR NEW.created_by_actor_id IS DISTINCT FROM app.current_actor_id()
  THEN
    RAISE EXCEPTION 'guarantee decision requires an authenticated evaluation owner';
  END IF;
  IF NOT (
    app.actor_has_role_scope(
      app.current_actor_id(), 'accountant',
      NEW.tenant_id, NEW.legal_entity_id, NEW.branch_id
    )
    OR app.actor_has_role_scope(
      app.current_actor_id(), 'finance_manager',
      NEW.tenant_id, NEW.legal_entity_id, NEW.branch_id
    )
  ) THEN
    RAISE EXCEPTION 'guarantee evaluator lacks accounting scope';
  END IF;

  SELECT
    status,
    effective_on,
    currency,
    policy_limit_minor,
    tier2_from_minor,
    tier3_from_minor,
    elevated_goods
  INTO
    rule_status,
    rule_effective_on,
    rule_currency,
    policy_limit,
    tier2_limit,
    tier3_limit,
    elevated
  FROM public.guarantee_rule_sets
  WHERE tenant_id = NEW.tenant_id
    AND legal_entity_id = NEW.legal_entity_id
    AND id = NEW.rule_set_id;

  IF NOT FOUND
    OR rule_status <> 'approved'
    OR rule_effective_on > NEW.ship_date
  THEN
    RAISE EXCEPTION 'guarantee decision requires an effective approved matching rule set';
  END IF;
  IF NEW.approved AND rule_currency <> NEW.currency THEN
    RAISE EXCEPTION 'approved guarantee currency must match its rule set';
  END IF;

  expected_tier := CASE
    WHEN NEW.declared_value_minor > policy_limit THEN 'T4_BEYOND_POLICY'
    WHEN NEW.declared_value_minor >= tier3_limit
      OR NEW.goods_class = ANY(elevated)
      THEN 'T3_DECLARE_PLUS'
    WHEN NEW.declared_value_minor >= tier2_limit THEN 'T2_AUTO_DECLARE'
    ELSE 'T1_LIABILITY_ONLY'
  END;
  IF NEW.tier <> expected_tier THEN
    RAISE EXCEPTION 'guarantee decision tier does not match its approved rule set';
  END IF;

  SELECT count(DISTINCT reference.instrument_id)
    INTO distinct_instrument_count
  FROM unnest(NEW.instrument_ids) AS reference(instrument_id);
  IF distinct_instrument_count <> cardinality(NEW.instrument_ids) THEN
    RAISE EXCEPTION 'guarantee decision instrument references must be unique';
  END IF;
  IF cardinality(NEW.reason_codes) <> (
    SELECT count(DISTINCT reason)
    FROM unnest(NEW.reason_codes) AS item(reason)
  ) THEN
    RAISE EXCEPTION 'guarantee decision reason codes must be unique';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM unnest(NEW.instrument_ids) AS reference(instrument_id)
    LEFT JOIN public.guarantee_instruments instrument
      ON instrument.tenant_id = NEW.tenant_id
      AND instrument.legal_entity_id = NEW.legal_entity_id
      AND instrument.branch_id = NEW.branch_id
      AND instrument.id = reference.instrument_id
    WHERE instrument.id IS NULL
  ) THEN
    RAISE EXCEPTION 'guarantee decision instrument scope mismatch';
  END IF;

  IF NEW.approved THEN
    IF NEW.tier = 'T1_LIABILITY_ONLY' AND cardinality(NEW.instrument_ids) <> 0 THEN
      RAISE EXCEPTION 'approved tier one guarantee must not declare policy instruments';
    END IF;
    IF NEW.tier IN ('T2_AUTO_DECLARE', 'T3_DECLARE_PLUS') THEN
      IF cardinality(NEW.instrument_ids) <> 1
        OR NOT EXISTS (
          SELECT 1
          FROM public.guarantee_instruments instrument
          WHERE instrument.id = ANY(NEW.instrument_ids)
            AND instrument.tenant_id = NEW.tenant_id
            AND instrument.legal_entity_id = NEW.legal_entity_id
            AND instrument.branch_id = NEW.branch_id
            AND instrument.status = 'verified'
            AND (
              (NEW.tier = 'T2_AUTO_DECLARE' AND instrument.kind = 'open_cargo_policy')
              OR
              (
                NEW.tier = 'T3_DECLARE_PLUS'
                AND instrument.kind IN ('open_cargo_policy', 'per_shipment_certificate')
              )
            )
            AND instrument.currency = NEW.currency
            AND instrument.issuer_approved
            AND instrument.coverage_limit_minor >= NEW.declared_value_minor
            AND instrument.valid_from <= NEW.ship_date
            AND instrument.valid_to >= NEW.ship_date
            AND NEW.goods_class = ANY(instrument.covered_goods)
            AND (NOT NEW.cross_border OR instrument.covers_cross_border)
            AND (NOT NEW.reefer_required OR instrument.reefer_breakdown_clause)
        )
      THEN
        RAISE EXCEPTION 'approved guarantee requires verified matching base coverage';
      END IF;
    END IF;
    IF NEW.tier IN ('T3_DECLARE_PLUS', 'T4_BEYOND_POLICY') THEN
      IF NEW.signature_level NOT IN ('advanced', 'qualified')
        OR NEW.sensor_check_passed IS DISTINCT FROM true
        OR NEW.electronic_seal_verified IS DISTINCT FROM true
      THEN
        RAISE EXCEPTION 'approved elevated guarantee requires signature sensor and seal evidence';
      END IF;
    END IF;
    IF NEW.tier = 'T4_BEYOND_POLICY' THEN
      IF cardinality(NEW.instrument_ids) <> 2
        OR NOT EXISTS (
          SELECT 1
          FROM public.guarantee_instruments instrument
          WHERE instrument.id = ANY(NEW.instrument_ids)
            AND instrument.tenant_id = NEW.tenant_id
            AND instrument.legal_entity_id = NEW.legal_entity_id
            AND instrument.branch_id = NEW.branch_id
            AND instrument.status = 'verified'
            AND instrument.kind IN ('open_cargo_policy', 'per_shipment_certificate')
            AND instrument.currency = NEW.currency
            AND instrument.issuer_approved
            AND instrument.coverage_limit_minor >= policy_limit
            AND instrument.valid_from <= NEW.ship_date
            AND instrument.valid_to >= NEW.ship_date
            AND NEW.goods_class = ANY(instrument.covered_goods)
            AND (NOT NEW.cross_border OR instrument.covers_cross_border)
            AND (NOT NEW.reefer_required OR instrument.reefer_breakdown_clause)
        )
        OR NOT EXISTS (
          SELECT 1
          FROM public.guarantee_instruments instrument
          WHERE instrument.id = ANY(NEW.instrument_ids)
            AND instrument.tenant_id = NEW.tenant_id
            AND instrument.legal_entity_id = NEW.legal_entity_id
            AND instrument.branch_id = NEW.branch_id
            AND instrument.status = 'verified'
            AND instrument.kind = 'bank_guarantee'
            AND instrument.currency = NEW.currency
            AND instrument.issuer_approved
            AND instrument.coverage_limit_minor >= (
              NEW.declared_value_minor - policy_limit
            )
            AND instrument.valid_from <= NEW.ship_date
            AND instrument.valid_to >= NEW.ship_date
        )
      THEN
        RAISE EXCEPTION 'approved tier four guarantee requires verified base and excess coverage';
      END IF;
      IF NEW.signature_level <> 'qualified'
        OR NEW.tenant_admin_approval_actor_id IS NULL
        OR NEW.finance_manager_approval_actor_id IS NULL
        OR NEW.tenant_admin_approval_actor_id = NEW.finance_manager_approval_actor_id
        OR NEW.tenant_admin_approval_actor_id = NEW.created_by_actor_id
        OR NEW.finance_manager_approval_actor_id = NEW.created_by_actor_id
        OR NOT app.actor_has_role_scope(
          NEW.tenant_admin_approval_actor_id, 'tenant_admin',
          NEW.tenant_id, NEW.legal_entity_id, NEW.branch_id
        )
        OR NOT app.actor_has_role_scope(
          NEW.finance_manager_approval_actor_id, 'finance_manager',
          NEW.tenant_id, NEW.legal_entity_id, NEW.branch_id
        )
      THEN
        RAISE EXCEPTION 'approved tier four guarantee requires independent tenant and finance control';
      END IF;
    END IF;
  END IF;

  NEW.created_at := clock_timestamp();
  RETURN NEW;
END $$;

CREATE TRIGGER guard_guarantee_rule_set
BEFORE INSERT OR UPDATE OR DELETE ON guarantee_rule_sets
FOR EACH ROW EXECUTE FUNCTION app.guard_guarantee_rule_set();

CREATE TRIGGER guard_guarantee_instrument
BEFORE INSERT OR UPDATE OR DELETE ON guarantee_instruments
FOR EACH ROW EXECUTE FUNCTION app.guard_guarantee_instrument();

CREATE TRIGGER guard_guarantee_decision
BEFORE INSERT OR UPDATE OR DELETE ON guarantee_decisions
FOR EACH ROW EXECUTE FUNCTION app.guard_guarantee_decision();

ALTER TABLE guarantee_rule_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE guarantee_rule_sets FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_guarantee_rule_sets ON guarantee_rule_sets
  USING (app.has_legal_entity_scope(tenant_id, legal_entity_id))
  WITH CHECK (app.has_legal_entity_scope(tenant_id, legal_entity_id));

ALTER TABLE guarantee_instruments ENABLE ROW LEVEL SECURITY;
ALTER TABLE guarantee_instruments FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_guarantee_instruments ON guarantee_instruments
  USING (app.has_branch_scope(tenant_id, legal_entity_id, branch_id))
  WITH CHECK (app.has_branch_scope(tenant_id, legal_entity_id, branch_id));

ALTER TABLE guarantee_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE guarantee_decisions FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_guarantee_decisions ON guarantee_decisions
  USING (app.has_branch_scope(tenant_id, legal_entity_id, branch_id))
  WITH CHECK (app.has_branch_scope(tenant_id, legal_entity_id, branch_id));

COMMIT;
